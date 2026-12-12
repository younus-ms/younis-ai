<?php
/**
 * Plugin Name:       يونس AI | Younis AI
 * Description:       تطبيق عربي لأسرة متلازمة داون: 11 بوتًا للأسئلة مع أدلة مصورة، لوحة تدريب، سجل حالات مجهول مع موافقة مستنيرة، استبيانات، إحصاءات تُخفي المجموعات الأقل من 5، وسجل تدقيق. نسخة تجريبية، لا تُدخل بيانات مرضى حقيقية.
 * Version:           1.0.0
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * Author:            Younis AI
 * License:           GPL-2.0-or-later
 * Text Domain:       younis-ai
 *
 * =====================================================================
 * ملف: younis-ai.php  (نقطة الدخول الرئيسية للإضافة)
 * الغرض: تعريف الثوابت، وتحميل ملفات الإضافة، وتسجيل خطافات التفعيل.
 *
 * فكرة التصميم:
 *  - لا نبني نظام مستخدمين أو جلسات خاصًا بنا: نستخدم مستخدمي ووردبريس
 *    وأدواره وصلاحياته (capabilities)، وكلمات المرور المجزأة عنده.
 *  - كل طلب إلى الخادم يمر عبر REST API الخاص بووردبريس مع nonce
 *    (رمز يمنع هجمات CSRF) و permission_callback (فحص صلاحية).
 *  - كل استعلام قاعدة بيانات يمر عبر $wpdb->prepare أو دوال $wpdb الآمنة.
 *  - الخصوصية: لا توجد خانة اسم أو هاتف أو رقم قومي أو أحرف أولى. كل حالة
 *    لها رمز مجهول مثل DS-0001. والخادم يرفض أي نص حر يشبه هاتفًا أو بريدًا أو رابطًا.
 * =====================================================================
 */

// منع فتح الملف مباشرة من المتصفح خارج ووردبريس.
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'YOUNIS_VERSION', '1.0.0' );
define( 'YOUNIS_FILE', __FILE__ );
define( 'YOUNIS_DIR', plugin_dir_path( __FILE__ ) );
define( 'YOUNIS_URL', plugin_dir_url( __FILE__ ) );
define( 'YOUNIS_MIN_K', 5 ); // أقل حجم مجموعة يُسمح بعرضه في الإحصاءات.

require_once YOUNIS_DIR . 'includes/class-younis-defs.php';      // تعريفات الأسئلة والتحقق منها.
require_once YOUNIS_DIR . 'includes/class-younis-db.php';        // الجداول والتدقيق والبوتات.
require_once YOUNIS_DIR . 'includes/class-younis-stats.php';     // الإحصاءات.
require_once YOUNIS_DIR . 'includes/class-younis-rest.php';      // نقاط REST.
require_once YOUNIS_DIR . 'includes/class-younis-front.php';     // الصفحة والـ shortcode وصفحة الإدارة.

register_activation_hook( __FILE__, array( 'Younis_DB', 'activate' ) );
add_action( 'plugins_loaded', array( 'Younis_DB', 'maybe_upgrade' ) );
add_action( 'rest_api_init', array( 'Younis_REST', 'register' ) );
add_filter( 'rest_pre_serve_request', array( 'Younis_REST', 'serve_raw' ), 10, 4 );
add_action( 'delete_user', array( 'Younis_DB', 'on_delete_user' ) );
Younis_Front::init();
