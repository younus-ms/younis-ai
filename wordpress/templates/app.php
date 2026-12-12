<?php
/**
 * =====================================================================
 * ملف: templates/app.php
 * الغرض: قالب صفحة مستقل (بلا قالب الموقع) يعرض تطبيق يونس AI بالعربية من اليمين لليسار.
 * wp_head و wp_footer ضروريان لتحميل الأنماط وشريط الإدارة والنصوص.
 * =====================================================================
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
wp_enqueue_style( 'younis-app', YOUNIS_URL . 'assets/style.css', array(), YOUNIS_VERSION );
?><!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>يونس AI</title>
<?php wp_head(); ?>
</head>
<body class="younis-page">
<?php echo Younis_Front::print_app(); // phpcs:ignore WordPress.Security.EscapeOutput -- المخرجات مهرَّبة داخل الدالة. ?>
<?php wp_footer(); ?>
</body>
</html>
