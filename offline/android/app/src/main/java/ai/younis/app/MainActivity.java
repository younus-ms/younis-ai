package ai.younis.app;
import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.net.Uri;
import android.webkit.*;
import android.widget.Toast;
import android.content.ContentValues;
import android.provider.MediaStore;
import android.os.Build;
import org.json.JSONObject;
import java.net.*;
import java.io.*;

public class MainActivity extends Activity {
 private WebView web;
 private static final String ORIGIN="https://younis.invalid";
 @Override public void onCreate(Bundle b){
  super.onCreate(b);web=new WebView(this);setContentView(web);
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  web.addJavascriptInterface(new Bridge(),"YounisNative");
  web.setWebViewClient(new WebViewClient(){
   @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
    Uri u=r.getUrl();if(!"younis.invalid".equals(u.getHost()))return new WebResourceResponse("text/plain","UTF-8",403,"Forbidden",null,new ByteArrayInputStream(new byte[0]));
    String p=u.getPath();if(p==null||p.equals("/"))p="/index.html";
    if(p.contains("..")||p.contains("\\"))return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
    String mime=p.endsWith(".html")?"text/html":p.endsWith(".js")?"text/javascript":p.endsWith(".css")?"text/css":p.endsWith(".png")?"image/png":p.endsWith(".svg")?"image/svg+xml":"application/json";
    try{return new WebResourceResponse(mime,"UTF-8",getAssets().open("web"+p));}catch(Exception e){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",null,new ByteArrayInputStream(new byte[0]));}
   }
   @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
    Uri u=r.getUrl();if("younis.invalid".equals(u.getHost())&&"https".equals(u.getScheme()))return false;
    if("https".equals(u.getScheme())||"http".equals(u.getScheme()))try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception e){}
    return true;
   }
  });
  web.loadUrl(ORIGIN+"/");
 }
 public class Bridge {
  @JavascriptInterface public String request(String url,String body,String key){
   HttpURLConnection c=null;
   try{
    URL u=new URL(url);if(!u.getProtocol().equals("http")&&!u.getProtocol().equals("https"))throw new Exception("عنوان غير صالح");
    if(!u.getPath().endsWith("/chat/completions")||u.getUserInfo()!=null)throw new Exception("مسار غير صالح");
    if(body.length()>32000||key.length()>2048)throw new Exception("الطلب كبير");
    c=(HttpURLConnection)u.openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(6000);c.setReadTimeout(25000);c.setRequestMethod("POST");c.setRequestProperty("Content-Type","application/json");if(!key.isEmpty())c.setRequestProperty("Authorization","Bearer "+key);c.setDoOutput(true);
    try(OutputStream o=c.getOutputStream()){o.write(body.getBytes("UTF-8"));}
    if(c.getResponseCode()!=200)throw new Exception("HTTP "+c.getResponseCode());
    ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[4096];try(InputStream in=c.getInputStream()){int n;while((n=in.read(buf))!=-1){out.write(buf,0,n);if(out.size()>200000)throw new Exception("الرد كبير");}}
    return out.toString("UTF-8");
   }catch(Exception e){try{return new JSONObject().put("error","تعذر الاتصال بالنموذج الاختياري. تحقق من العنوان والشبكة.").toString();}catch(Exception z){return "{}";}}
   finally{if(c!=null)c.disconnect();}
  }
  @JavascriptInterface public void saveFile(String name,String text){
   if(!name.matches("younis-[a-z.-]+")||text.length()>5000000)return;
   try{
    if(Build.VERSION.SDK_INT>=29){ContentValues v=new ContentValues();v.put(MediaStore.Downloads.DISPLAY_NAME,name);v.put(MediaStore.Downloads.MIME_TYPE,"text/plain");v.put(MediaStore.Downloads.IS_PENDING,1);Uri uri=getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,v);if(uri==null)throw new Exception();try(OutputStream o=getContentResolver().openOutputStream(uri)){o.write(text.getBytes("UTF-8"));}v.clear();v.put(MediaStore.Downloads.IS_PENDING,0);getContentResolver().update(uri,v,null,null);}
    else {File file=new File(getExternalFilesDir(null),name);try(FileOutputStream o=new FileOutputStream(file)){o.write(text.getBytes("UTF-8"));}}
    runOnUiThread(()->Toast.makeText(MainActivity.this,"تم حفظ الملف. أندرويد 10 فأحدث: مجلد التنزيلات. الأقدم: مجلد التطبيق.",Toast.LENGTH_LONG).show());
   }catch(Exception e){runOnUiThread(()->Toast.makeText(MainActivity.this,"تعذر حفظ الملف",Toast.LENGTH_LONG).show());}
  }
 }
 @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
}
