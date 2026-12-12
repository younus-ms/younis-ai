<?php
/**
 * =====================================================================
 * ملف: includes/class-younis-front.php
 * الغرض: عرض التطبيق للزائر:
 *  1) صفحة مستقلة تُنشأ تلقائيًا عند التفعيل (عنوانها "يونس AI") وتستعمل قالبًا
 *     نظيفًا بلا قالب موقعك، حتى لا يتعارض تصميم القالب مع التطبيق.
 *  2) الشورت كود [younis_app] لو أردت وضع التطبيق داخل أي صفحة.
 *  3) صفحة في لوحة الإدارة "يونس AI" فيها الرابط وشرح سريع.
 *
 * التطبيق نفسه ملفات JavaScript (وحدات ES) في مجلد assets، ترسم الشاشات
 * وتتصل بنقاط REST. نمرر لها: عنوان REST، و nonce، وروابط الدخول والخروج.
 * =====================================================================
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Younis_Front {

	public static function init() {
		add_shortcode( 'younis_app', array( __CLASS__, 'shortcode' ) );
		add_filter( 'template_include', array( __CLASS__, 'template' ), 99 );
		add_action( 'admin_menu', array( __CLASS__, 'admin_menu' ) );
	}

	/** ينشئ صفحة التطبيق مرة واحدة ويحفظ رقمها. */
	public static function ensure_page() {
		$id = (int) get_option( 'younis_page_id' );
		if ( $id && 'page' === get_post_type( $id ) && 'trash' !== get_post_status( $id ) ) {
			return $id;
		}
		$id = wp_insert_post( array(
			'post_title'   => 'يونس AI',
			'post_name'    => 'younis-ai',
			'post_content' => '[younis_app]',
			'post_status'  => 'publish',
			'post_type'    => 'page',
		) );
		if ( $id && ! is_wp_error( $id ) ) {
			update_option( 'younis_page_id', (int) $id );
			return (int) $id;
		}
		return 0;
	}

	/** إعدادات تُمرَّر للجافاسكربت. */
	private static function config() {
		$here = ( is_singular() && get_queried_object_id() ) ? get_permalink( get_queried_object_id() ) : home_url( '/' );
		return array(
			'rest'      => untrailingslashit( rest_url( Younis_REST::NS ) ), // يعمل مع الروابط الدائمة العادية و?rest_route= أيضًا.
			'nonce'     => wp_create_nonce( 'wp_rest' ),
			'assets'    => YOUNIS_URL . 'assets/',
			'loginUrl'  => wp_specialchars_decode( wp_login_url( $here ), ENT_QUOTES ),
			'logoutUrl' => wp_specialchars_decode( wp_logout_url( $here ), ENT_QUOTES ), // wp_logout_url يرجع &amp; فنفكّ ترميزها لأنها ستوضع في خاصية href عبر JS.
			'profileUrl' => admin_url( 'profile.php' ),
		);
	}

	/** يطبع وسم الإعدادات ووسم الوحدة الرئيسية. */
	public static function print_app( $root_id = 'younis-root' ) {
		$cfg = self::config();
		$ver = rawurlencode( YOUNIS_VERSION );
		$out  = '<div id="' . esc_attr( $root_id ) . '"><div class="yn-loading" dir="rtl">جارٍ التحميل...</div></div>';
		$out .= '<script>window.YOUNIS=' . wp_json_encode( $cfg ) . ';</script>';
		$out .= '<script type="module" src="' . esc_url( YOUNIS_URL . 'assets/js/app.js?ver=' . $ver ) . '"></script>';
		return $out;
	}

	public static function shortcode() {
		wp_enqueue_style( 'younis-app', YOUNIS_URL . 'assets/style.css', array(), YOUNIS_VERSION );
		return self::print_app();
	}

	/** صفحتنا تستعمل قالبًا نظيفًا مستقلًا. */
	public static function template( $tpl ) {
		$id = (int) get_option( 'younis_page_id' );
		if ( $id && is_page( $id ) ) {
			return YOUNIS_DIR . 'templates/app.php';
		}
		return $tpl;
	}

	public static function admin_menu() {
		add_menu_page( 'يونس AI', 'يونس AI', 'younis_enter_data', 'younis-ai', array( __CLASS__, 'admin_page' ), 'dashicons-heart', 58 );
	}

	public static function admin_page() {
		$id  = (int) get_option( 'younis_page_id' );
		$url = $id ? get_permalink( $id ) : '';
		echo '<div class="wrap" dir="rtl"><h1>يونس AI</h1>';
		echo '<p><b>نسخة تجريبية.</b> لا تُدخل بيانات مرضى حقيقية، ولا توجد خانات للاسم أو الهاتف عمدًا.</p>';
		if ( $url ) {
			echo '<p><a class="button button-primary" href="' . esc_url( $url ) . '" target="_blank" rel="noopener">فتح تطبيق يونس AI</a></p>';
		} else {
			echo '<p>لم يتم العثور على صفحة التطبيق. أنشئ صفحة جديدة وضع فيها الشورت كود <code>[younis_app]</code>.</p>';
		}
		echo '<h2>الصلاحيات</h2><ul style="list-style:disc;margin-right:20px">';
		echo '<li><b>مدير ووردبريس</b> و<b>مدير يونس AI</b>: كل شيء (تدريب البوتات، المستخدمون، التصدير، التدقيق، البيانات التجريبية).</li>';
		echo '<li><b>مدخل بيانات يونس AI</b>: يضيف حالاته ويرى إحصاءات التجميع، ولا يرى حالات غيره.</li>';
		echo '</ul><p>لإضافة مدخل بيانات: من داخل التطبيق (السجل ثم الحساب والخصوصية ثم المستخدمون)، أو من «المستخدمون» في ووردبريس باختيار الدور.</p></div>';
	}
}
