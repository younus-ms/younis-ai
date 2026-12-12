package ai.younis.app;

// =====================================================================
// تطبيق يونس AI للأندرويد: غلاف بسيط حول واجهة الويب نفسها.
// كل المكونات (البوتات، لوحة التدريب، السجل، الاستبيانات، الإحصاءات، النموذج اللغوي)
// تعمل على خادم يونس AI الذي تشغّله أنت. هذا التطبيق يفتح عنوان الخادم فقط،
// ولا يخزّن أي بيانات طبية على الهاتف سوى جلسة الدخول (كوكي) داخل WebView.
// =====================================================================
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String PREFS = "younis";
    private static final String KEY_URL = "server_url";
    private static final int BLUE = Color.parseColor("#3B82C4");
    private static final int INK = Color.parseColor("#24456B");
    private static final int CREAM = Color.parseColor("#FFFBF5");

    private WebView web;
    private FrameLayout root;
    private String serverUrl;
    private boolean failed;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        root = new FrameLayout(this);
        root.setBackgroundColor(CREAM);
        setContentView(root);
        serverUrl = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_URL, null);
        if (serverUrl == null) showSetup(null); else showWeb();
    }

    private int dp(int v) { return (int) (v * getResources().getDisplayMetrics().density); }

    private TextView text(String s, int sp, boolean bold, int color) {
        TextView t = new TextView(this);
        t.setText(s); t.setTextSize(sp); t.setTextColor(color);
        t.setTypeface(null, bold ? Typeface.BOLD : Typeface.NORMAL);
        t.setGravity(Gravity.START); t.setLineSpacing(0, 1.3f);
        return t;
    }

    private Button button(String s, boolean primary) {
        Button x = new Button(this);
        x.setText(s); x.setAllCaps(false); x.setTextSize(17);
        x.setTextColor(primary ? Color.WHITE : BLUE);
        x.setBackgroundColor(primary ? BLUE : Color.parseColor("#E7F1FB"));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52));
        lp.topMargin = dp(12); x.setLayoutParams(lp);
        return x;
    }

    // شاشة إدخال عنوان الخادم (أول تشغيل، أو عند التغيير، أو عند فشل الاتصال).
    private void showSetup(String error) {
        if (web != null) { web.destroy(); web = null; }
        root.removeAllViews();
        ScrollView sv = new ScrollView(this);
        sv.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(24), dp(40), dp(24), dp(24));
        col.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        col.addView(text("يونس AI", 30, true, INK));
        col.addView(text("اربط التطبيق بخادم يونس AI", 20, true, BLUE));
        TextView help = text("شغّل الخادم على جهازك (انظر دليل الموبايل)، ثم اكتب عنوانه هنا. "
                + "إذا كان الهاتف والكمبيوتر على نفس الواي فاي فالعنوان يشبه:\nhttp://192.168.1.20:3000\n"
                + "وإذا وضعت الخادم على الإنترنت بـ HTTPS فاكتب عنوانه (https://...).", 16, false, INK);
        help.setPadding(0, dp(12), 0, dp(12)); col.addView(help);
        final EditText et = new EditText(this);
        et.setHint("http://192.168.1.20:3000");
        et.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        et.setSingleLine(true); et.setImeOptions(EditorInfo.IME_ACTION_GO);
        et.setLayoutDirection(View.LAYOUT_DIRECTION_LTR); et.setTextDirection(View.TEXT_DIRECTION_LTR);
        et.setGravity(Gravity.START);
        if (serverUrl != null) et.setText(serverUrl);
        col.addView(et);
        if (error != null) { TextView e = text(error, 15, false, Color.parseColor("#8A2B22")); e.setPadding(0, dp(8), 0, 0); col.addView(e); }
        Button go = button("اتصال", true);
        go.setOnClickListener(v -> connect(et.getText().toString()));
        et.setOnEditorActionListener((v, a, ev) -> { connect(et.getText().toString()); return true; });
        col.addView(go);
        if (serverUrl != null) {
            Button retry = button("إعادة المحاولة بالعنوان المحفوظ", false);
            retry.setOnClickListener(v -> showWeb());
            col.addView(retry);
        }
        TextView note = text("تنبيه: نسخة تجريبية للتعلم. لا تُدخل أسماء أو أرقام هواتف أو بيانات تعريفية للمرضى. "
                + "الإجابات توعوية ولا تغني عن الطبيب.", 14, false, Color.parseColor("#5B6B80"));
        note.setPadding(0, dp(20), 0, 0); col.addView(note);
        sv.addView(col);
        root.addView(sv);
    }

    private void connect(String raw) {
        String u = raw == null ? "" : raw.trim();
        if (u.isEmpty()) { showSetup("اكتب عنوان الخادم."); return; }
        if (!u.matches("(?i)^https?://.*")) u = "http://" + u;
        while (u.endsWith("/")) u = u.substring(0, u.length() - 1);
        if (!Uri.parse(u).isHierarchical() || Uri.parse(u).getHost() == null) { serverUrl = null; showSetup("العنوان غير صالح."); return; }
        serverUrl = u;
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_URL, u).apply();
        showWeb();
    }

    private void showWeb() {
        root.removeAllViews();
        failed = false;
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportZoom(false);
        CookieManager.getInstance().setAcceptCookie(true);
        final String host = Uri.parse(serverUrl).getHost();
        final int port = Uri.parse(serverUrl).getPort();
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                boolean same = host != null && host.equalsIgnoreCase(u.getHost()) && u.getPort() == port;
                if (same) return false;
                // روابط المصادر الخارجية تُفتح في المتصفح لا داخل التطبيق.
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* لا متصفح */ }
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame() && !failed) {
                    failed = true;
                    showSetup("تعذّر الاتصال بالخادم (" + serverUrl + "). تأكد أن الخادم يعمل وأن الهاتف على نفس الشبكة، ثم أعد المحاولة أو غيّر العنوان.");
                }
            }
        });
        web.setDownloadListener((url, ua, cd, mime, len) -> {
            try {
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                req.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url));
                req.addRequestHeader("User-Agent", ua);
                req.setMimeType(mime);
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, URLUtil.guessFileName(url, cd, mime));
                ((DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE)).enqueue(req);
                Toast.makeText(this, "بدأ التنزيل، ستجده في مجلد التنزيلات", Toast.LENGTH_LONG).show();
            } catch (Exception e) {
                Toast.makeText(this, "تعذّر التنزيل", Toast.LENGTH_LONG).show();
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        // زر صغير لتغيير عنوان الخادم (أعلى اليسار، شفاف).
        Button gear = new Button(this);
        gear.setText("⚙"); gear.setTextSize(16); gear.setTextColor(Color.WHITE);
        gear.setBackgroundColor(Color.parseColor("#66000000"));
        gear.setContentDescription("تغيير عنوان الخادم");
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(dp(36), dp(36), Gravity.TOP | Gravity.LEFT);
        lp.setMargins(dp(6), dp(6), 0, 0);
        gear.setLayoutParams(lp); gear.setPadding(0, 0, 0, 0); gear.setMinWidth(0); gear.setMinHeight(0);
        gear.setOnClickListener(v -> showSetup(null));
        root.addView(gear);
        web.loadUrl(serverUrl);
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
