<?php
/**
 * ملف: uninstall.php
 * يعمل فقط عند "حذف" الإضافة من لوحة ووردبريس (وليس عند التعطيل).
 * تحذير: يحذف كل جداول يونس AI (الحالات، الاستبيانات، الموافقات، التدقيق، البوتات) نهائيًا.
 * خذ نسخة احتياطية من قاعدة البيانات قبل الحذف إن كانت فيها بيانات تهمك.
 */
if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}
global $wpdb;
foreach ( array( 'cases', 'case_surveys', 'consents', 'audit_log', 'bots', 'bot_qa' ) as $t ) {
	$wpdb->query( 'DROP TABLE IF EXISTS ' . $wpdb->prefix . 'younis_' . $t ); // phpcs:ignore
}
delete_option( 'younis_db_version' );
delete_option( 'younis_case_seq' );
$page = (int) get_option( 'younis_page_id' );
if ( $page ) {
	wp_delete_post( $page, true );
}
delete_option( 'younis_page_id' );
remove_role( 'younis_admin' );
remove_role( 'younis_entry' );
$admin = get_role( 'administrator' );
if ( $admin ) {
	$admin->remove_cap( 'younis_manage' );
	$admin->remove_cap( 'younis_enter_data' );
}
