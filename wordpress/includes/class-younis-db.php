<?php
/**
 * =====================================================================
 * ملف: includes/class-younis-db.php
 * الغرض: إنشاء جداول القاعدة، الأدوار والصلاحيات، تعبئة البوتات، سجل التدقيق،
 * رمز الحالة التالي، وتنظيف بيانات المستخدم عند حذفه.
 *
 * الجداول (كلها بالبادئة wp_younis_ أو بادئة موقعك):
 *  cases         الحالات (رمز مجهول + إجابات JSON). لا توجد خانة اسم أو هاتف.
 *  case_surveys  الاستبيانات الإضافية لكل حالة.
 *  consents      الموافقة المستنيرة: صف لكل مستخدم. لا نخزن الأحرف الأولى.
 *  audit_log     من فعل ماذا ومتى (بدون محتوى طبي).
 *  bots, bot_qa  البوتات وأسئلتها وإجاباتها (يعدلها المدير).
 *
 * نستخدم dbDelta الخاصة بووردبريس لإنشاء الجداول، فهي تعمل على MySQL وMariaDB.
 * كل الأوقات مخزنة كعدد مللي ثانية (BIGINT) لتبقى بسيطة وقابلة للنقل.
 * =====================================================================
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Younis_DB {
	const DB_VERSION = '1';

	/** اسم جدول بالبادئة الصحيحة. */
	public static function t( $name ) {
		global $wpdb;
		return $wpdb->prefix . 'younis_' . $name;
	}

	/** الوقت الحالي بالمللي ثانية. */
	public static function now_ms() {
		return (int) round( microtime( true ) * 1000 );
	}

	// -----------------------------------------------------------------
	// التفعيل: جداول + أدوار + بوتات + صفحة التطبيق.
	// -----------------------------------------------------------------
	public static function activate() {
		self::create_tables();
		self::add_roles();
		self::seed_bots();
		Younis_Front::ensure_page();
		update_option( 'younis_db_version', self::DB_VERSION );
	}

	/** يعمل عند كل تحميل: يرقّي القاعدة لو تغير رقم الإصدار (للتحديثات المستقبلية). */
	public static function maybe_upgrade() {
		if ( get_option( 'younis_db_version' ) !== self::DB_VERSION ) {
			self::create_tables();
			update_option( 'younis_db_version', self::DB_VERSION );
		}
	}

	public static function create_tables() {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$cc = $wpdb->get_charset_collate();
		// ملاحظة: dbDelta حساسة للتنسيق: حقلان بين فاصلتين، ومسافتان بعد PRIMARY KEY.
		$sql   = array();
		$sql[] = 'CREATE TABLE ' . self::t( 'cases' ) . " (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  code varchar(20) NOT NULL,
  owner_id bigint(20) unsigned NOT NULL,
  is_draft tinyint(1) NOT NULL DEFAULT 1,
  is_demo tinyint(1) NOT NULL DEFAULT 0,
  answers longtext NOT NULL,
  created_at bigint(20) NOT NULL,
  updated_at bigint(20) NOT NULL,
  PRIMARY KEY  (id),
  UNIQUE KEY code (code),
  KEY owner_id (owner_id)
) $cc;";
		$sql[] = 'CREATE TABLE ' . self::t( 'case_surveys' ) . " (
  case_id bigint(20) unsigned NOT NULL,
  survey_id varchar(20) NOT NULL,
  answers longtext NOT NULL,
  done tinyint(1) NOT NULL DEFAULT 0,
  updated_at bigint(20) NOT NULL,
  PRIMARY KEY  (case_id,survey_id)
) $cc;";
		$sql[] = 'CREATE TABLE ' . self::t( 'consents' ) . " (
  user_id bigint(20) unsigned NOT NULL,
  version varchar(20) NOT NULL,
  who text NOT NULL,
  sub text NULL,
  research varchar(400) NULL,
  findings varchar(400) NULL,
  at bigint(20) NOT NULL,
  PRIMARY KEY  (user_id)
) $cc;";
		$sql[] = 'CREATE TABLE ' . self::t( 'audit_log' ) . " (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  at bigint(20) NOT NULL,
  user_id bigint(20) unsigned NULL,
  username varchar(60) NULL,
  action varchar(40) NOT NULL,
  detail varchar(255) NOT NULL DEFAULT '',
  PRIMARY KEY  (id)
) $cc;";
		$sql[] = 'CREATE TABLE ' . self::t( 'bots' ) . " (
  id varchar(40) NOT NULL,
  name varchar(100) NOT NULL,
  pos int(11) NOT NULL DEFAULT 0,
  PRIMARY KEY  (id)
) $cc;";
		$sql[] = 'CREATE TABLE ' . self::t( 'bot_qa' ) . " (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  bot_id varchar(40) NOT NULL,
  q text NOT NULL,
  a longtext NOT NULL,
  tags text NOT NULL,
  confirm tinyint(1) NOT NULL DEFAULT 0,
  src longtext NOT NULL,
  pos int(11) NOT NULL DEFAULT 0,
  PRIMARY KEY  (id),
  KEY bot_id (bot_id)
) $cc;";
		foreach ( $sql as $s ) {
			dbDelta( $s );
		}
	}

	// -----------------------------------------------------------------
	// الأدوار والصلاحيات (نظام ووردبريس نفسه):
	//  younis_manage      = إدارة كاملة (تدريب، مستخدمون، تصدير، تدقيق، بيانات تجريبية)
	//  younis_enter_data  = إدخال حالات وعرض الإحصاءات (حالاته فقط)
	// دور "مدير يونس" و"مدخل بيانات يونس" + مدير ووردبريس يحصل على الصلاحيتين.
	// -----------------------------------------------------------------
	public static function add_roles() {
		add_role( 'younis_admin', 'مدير يونس AI', array( 'read' => true, 'younis_manage' => true, 'younis_enter_data' => true ) );
		add_role( 'younis_entry', 'مدخل بيانات يونس AI', array( 'read' => true, 'younis_enter_data' => true ) );
		$admin = get_role( 'administrator' );
		if ( $admin ) {
			$admin->add_cap( 'younis_manage' );
			$admin->add_cap( 'younis_enter_data' );
		}
	}

	// -----------------------------------------------------------------
	// تعبئة البوتات الأولية من data/bots-seed.json (عند أول تفعيل فقط).
	// بعدها تصبح القاعدة هي المرجع وتعديلات المدير تبقى.
	// -----------------------------------------------------------------
	public static function seed_bots( $force = false ) {
		global $wpdb;
		$has = (int) $wpdb->get_var( 'SELECT COUNT(*) FROM ' . self::t( 'bots' ) );
		if ( $has && ! $force ) {
			return;
		}
		$seed = json_decode( file_get_contents( YOUNIS_DIR . 'data/bots-seed.json' ), true );
		foreach ( $seed as $bi => $b ) {
			$wpdb->insert( self::t( 'bots' ), array( 'id' => $b['id'], 'name' => $b['name'], 'pos' => $bi ), array( '%s', '%s', '%d' ) );
			foreach ( $b['qa'] as $qi => $x ) {
				self::insert_qa( $b['id'], array(
					'q' => $x['q'], 'a' => $x['a'], 'tags' => $x['tags'] ?? '', 'confirm' => ! empty( $x['confirm'] ) ? 1 : 0, 'src' => $x['src'] ?? array(),
				), $qi );
			}
		}
	}

	public static function insert_qa( $bot_id, $x, $pos ) {
		global $wpdb;
		$wpdb->insert( self::t( 'bot_qa' ), array(
			'bot_id'  => $bot_id,
			'q'       => $x['q'],
			'a'       => $x['a'],
			'tags'    => $x['tags'],
			'confirm' => (int) $x['confirm'],
			'src'     => wp_json_encode( $x['src'], JSON_UNESCAPED_UNICODE ),
			'pos'     => (int) $pos,
		), array( '%s', '%s', '%s', '%s', '%d', '%s', '%d' ) );
	}

	// -----------------------------------------------------------------
	// رمز الحالة التالي: DS-0001, DS-0002 ... من عداد لا يعود للوراء
	// (فلا يتكرر رمز حالة محذوفة). نستخدم قفل MySQL بسيطًا عبر UPDATE ذري.
	// -----------------------------------------------------------------
	public static function next_case_code() {
		global $wpdb;
		add_option( 'younis_case_seq', 0, '', 'no' );
		// زيادة ذرية في استعلام واحد، ثم قراءة القيمة.
		$wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->options} SET option_value = CAST(option_value AS UNSIGNED) + 1 WHERE option_name = %s", 'younis_case_seq' ) );
		wp_cache_delete( 'younis_case_seq', 'options' );
		wp_cache_delete( 'alloptions', 'options' );
		$n = (int) $wpdb->get_var( $wpdb->prepare( "SELECT option_value FROM {$wpdb->options} WHERE option_name = %s", 'younis_case_seq' ) );
		return 'DS-' . str_pad( (string) $n, 4, '0', STR_PAD_LEFT );
	}

	// -----------------------------------------------------------------
	// سجل التدقيق.
	// -----------------------------------------------------------------
	public static function audit( $user_id, $action, $detail = '' ) {
		global $wpdb;
		$u = $user_id ? get_userdata( $user_id ) : null;
		$wpdb->insert( self::t( 'audit_log' ), array(
			'at'       => self::now_ms(),
			'user_id'  => $user_id ? (int) $user_id : null,
			'username' => $u ? $u->user_login : null,
			'action'   => substr( $action, 0, 40 ),
			'detail'   => substr( (string) $detail, 0, 255 ),
		), array( '%d', '%d', '%s', '%s', '%s' ) );
	}

	// -----------------------------------------------------------------
	// عند حذف مستخدم ووردبريس: نحذف حالاته واستباناته وموافقته
	// (يعوّض قاعدة الحذف المتسلسل CASCADE غير الموجودة في MySQL مع dbDelta).
	// -----------------------------------------------------------------
	public static function on_delete_user( $user_id ) {
		global $wpdb;
		$user_id = (int) $user_id;
		$ids     = $wpdb->get_col( $wpdb->prepare( 'SELECT id FROM ' . self::t( 'cases' ) . ' WHERE owner_id = %d', $user_id ) );
		foreach ( $ids as $id ) {
			$wpdb->delete( self::t( 'case_surveys' ), array( 'case_id' => (int) $id ), array( '%d' ) );
		}
		$wpdb->delete( self::t( 'cases' ), array( 'owner_id' => $user_id ), array( '%d' ) );
		$wpdb->delete( self::t( 'consents' ), array( 'user_id' => $user_id ), array( '%d' ) );
	}
}
