<?php
/**
 * =====================================================================
 * ملف: includes/class-younis-rest.php
 * الغرض: كل نقاط الواجهة البرمجية (REST) التي تتصل بها صفحة التطبيق.
 * العنوان الأساسي: /wp-json/younis/v1/...
 *
 * الأمان (من ووردبريس نفسه، بلا ابتكار):
 *  - الجلسة: كوكي ووردبريس. و nonce (رأس X-WP-Nonce) إلزامي مع كل طلب
 *    يعتمد على الكوكي، وبدونه يعتبر ووردبريس الطلب بلا مستخدم (حماية CSRF).
 *  - الصلاحية: كل مسار له permission_callback يفحص current_user_can.
 *      public            = بلا تسجيل دخول (البوتات والحالة العامة)
 *      younis_enter_data = مدير أو مدخل بيانات
 *      younis_manage     = المدير فقط
 *  - قاعدة البيانات: $wpdb->prepare أو دوال $wpdb (insert/update/delete) المهيأة.
 *  - المدخلات: تمر على Younis_Defs (قبول القيم المعروفة فقط) ثم sanitize_*.
 *  - ملكية الحالات: مدخل البيانات يرى حالاته فقط، والمدير يرى الكل. نرجع 404 لا 403
 *    كي لا نكشف وجود حالة لا يملكها.
 * =====================================================================
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Younis_REST {
	const NS = 'younis/v1';

	// ---------------- فحوص الصلاحية ----------------
	public static function perm_user() {
		return current_user_can( 'younis_enter_data' ) ? true : new WP_Error( 'younis_forbidden', 'سجّل الدخول بحساب له صلاحية على هذا النظام.', array( 'status' => is_user_logged_in() ? 403 : 401 ) );
	}
	public static function perm_admin() {
		return current_user_can( 'younis_manage' ) ? true : new WP_Error( 'younis_forbidden', 'هذه العملية للمدير فقط.', array( 'status' => is_user_logged_in() ? 403 : 401 ) );
	}

	/** يغلّف الدالة: يحوّل أخطاء التحقق إلى رد JSON برسالة عربية ورمز حالة. */
	private static function wrap( $fn ) {
		return function ( WP_REST_Request $req ) use ( $fn ) {
			try {
				$out = call_user_func( $fn, $req );
				return $out instanceof WP_REST_Response ? $out : new WP_REST_Response( $out, 200 );
			} catch ( Younis_Error $e ) {
				return new WP_REST_Response( array( 'error' => $e->getMessage() ), $e->status );
			}
		};
	}

	private static function route( $methods, $path, $perm, $fn ) {
		register_rest_route( self::NS, $path, array(
			'methods'             => $methods,
			'callback'            => self::wrap( $fn ),
			'permission_callback' => $perm,
		) );
	}

	public static function register() {
		$pub   = '__return_true'; // قراءة عامة مقصودة: البوتات وحالة الدخول فقط.
		$user  = array( __CLASS__, 'perm_user' );
		$admin = array( __CLASS__, 'perm_admin' );
		$C     = array( __CLASS__, 'h_' ); // اختصار لأسماء الدوال

		self::route( 'GET', '/state', $pub, array( __CLASS__, 'h_state' ) );
		self::route( 'GET', '/bots', $pub, array( __CLASS__, 'h_bots' ) );

		self::route( 'GET', '/consent', $user, array( __CLASS__, 'h_consent_get' ) );
		self::route( 'POST', '/consent', $user, array( __CLASS__, 'h_consent_set' ) );
		self::route( 'DELETE', '/consent', $user, array( __CLASS__, 'h_consent_del' ) );

		self::route( 'GET', '/cases', $user, array( __CLASS__, 'h_cases' ) );
		self::route( 'POST', '/cases', $user, array( __CLASS__, 'h_case_create' ) );
		self::route( 'GET', '/cases/(?P<id>\d+)', $user, array( __CLASS__, 'h_case_get' ) );
		self::route( 'PUT,PATCH', '/cases/(?P<id>\d+)', $user, array( __CLASS__, 'h_case_update' ) );
		self::route( 'DELETE', '/cases/(?P<id>\d+)', $user, array( __CLASS__, 'h_case_delete' ) );
		self::route( 'PUT,POST', '/cases/(?P<id>\d+)/surveys/(?P<sid>[a-z]+)', $user, array( __CLASS__, 'h_survey_save' ) );

		self::route( 'GET', '/stats', $user, array( __CLASS__, 'h_stats' ) );
		self::route( 'POST', '/account/password', $user, array( __CLASS__, 'h_password' ) );
		self::route( 'DELETE', '/account', $user, array( __CLASS__, 'h_account_delete' ) );

		self::route( 'GET', '/export/cases.csv', $admin, array( __CLASS__, 'h_export_cases' ) );
		self::route( 'GET', '/export/survey/(?P<sid>[a-z]+)\.csv', $admin, array( __CLASS__, 'h_export_survey' ) );

		self::route( 'GET', '/users', $admin, array( __CLASS__, 'h_users' ) );
		self::route( 'POST', '/users', $admin, array( __CLASS__, 'h_user_create' ) );
		self::route( 'POST', '/users/(?P<id>\d+)/password', $admin, array( __CLASS__, 'h_user_password' ) );
		self::route( 'DELETE', '/users/(?P<id>\d+)', $admin, array( __CLASS__, 'h_user_delete' ) );
		self::route( 'GET', '/audit', $admin, array( __CLASS__, 'h_audit' ) );

		self::route( 'POST', '/demo', $admin, array( __CLASS__, 'h_demo_load' ) );
		self::route( 'DELETE', '/demo', $admin, array( __CLASS__, 'h_demo_clear' ) );

		self::route( 'POST', '/bots/(?P<id>[A-Za-z0-9_-]+)/qa', $admin, array( __CLASS__, 'h_qa_add' ) );
		self::route( 'PUT,POST', '/qa/(?P<id>\d+)', $admin, array( __CLASS__, 'h_qa_edit' ) );
		self::route( 'DELETE', '/qa/(?P<id>\d+)', $admin, array( __CLASS__, 'h_qa_delete' ) );
		self::route( 'GET', '/bots-export', $admin, array( __CLASS__, 'h_bots_export' ) );
		self::route( 'POST', '/bots-import', $admin, array( __CLASS__, 'h_bots_import' ) );
		self::route( 'POST', '/bots-reset', $admin, array( __CLASS__, 'h_bots_reset' ) );
	}

	/** يرسل ردًا خامًا (CSV) بدل JSON، بتصفية rest_pre_serve_request. */
	public static function serve_raw( $served, $result, $request, $server ) {
		if ( $result instanceof WP_REST_Response && $result->get_headers() && isset( $result->get_headers()['X-Younis-Raw'] ) ) {
			echo $result->get_data(); // phpcs:ignore WordPress.Security.EscapeOutput -- ملف CSV نصي، يُهرَّب داخليًا.
			return true;
		}
		return $served;
	}

	private static function me() {
		return get_current_user_id();
	}
	private static function body( WP_REST_Request $req ) {
		$b = $req->get_json_params();
		return is_array( $b ) ? $b : array();
	}
	private static function fail( $status, $msg ) {
		throw new Younis_Error( $msg, $status );
	}
	private static function json( $v ) {
		return wp_json_encode( $v, JSON_UNESCAPED_UNICODE );
	}
	/** كائن JSON فارغ بدل مصفوفة فارغة، كي تقرأه الواجهة ككائن. */
	private static function obj( $a ) {
		return empty( $a ) ? new stdClass() : $a;
	}

	// ---------------- مساعدات الحالات ----------------
	/** يجلب حالة مع فحص الملكية (المدير يرى الكل، المدخل حالاته فقط). */
	private static function get_case_row( $id ) {
		global $wpdb;
		$row = $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . Younis_DB::t( 'cases' ) . ' WHERE id = %d', (int) $id ), ARRAY_A );
		if ( ! $row || ( ! current_user_can( 'younis_manage' ) && (int) $row['owner_id'] !== self::me() ) ) {
			self::fail( 404, 'الحالة غير موجودة.' );
		}
		return $row;
	}
	private static function surveys_of( $case_id ) {
		global $wpdb;
		$out  = array();
		$rows = $wpdb->get_results( $wpdb->prepare( 'SELECT survey_id, answers, done FROM ' . Younis_DB::t( 'case_surveys' ) . ' WHERE case_id = %d', (int) $case_id ), ARRAY_A );
		foreach ( $rows as $s ) {
			$a                    = json_decode( $s['answers'], true ) ?: array();
			$out[ $s['survey_id'] ] = array( 'a' => self::obj( $a ), 'done' => (bool) $s['done'], 'pct' => Younis_Defs::dev_complete( $s['survey_id'], $a ) );
		}
		return self::obj( $out );
	}
	private static function case_dto( $row, $detail ) {
		$a    = json_decode( $row['answers'], true ) ?: array();
		$base = array(
			'id' => (int) $row['id'], 'code' => $row['code'], 'draft' => (bool) $row['is_draft'], 'demo' => (bool) $row['is_demo'],
			'createdAt' => (int) $row['created_at'], 'pct' => Younis_Defs::complete( $a ),
			'sex' => $a['sex'] ?? '', 'age' => $a['age'] ?? '', 'gov' => $a['gov'] ?? '', 'dx' => $a['dx'] ?? '',
		);
		if ( ! $detail ) {
			return $base;
		}
		return $base + array( 'a' => self::obj( $a ), 'sv' => self::surveys_of( $row['id'] ) );
	}
	private static function has_consent( $uid = null ) {
		global $wpdb;
		return (bool) $wpdb->get_var( $wpdb->prepare( 'SELECT 1 FROM ' . Younis_DB::t( 'consents' ) . ' WHERE user_id = %d', $uid ?: self::me() ) );
	}
	private static function require_consent() {
		if ( ! self::has_consent() ) {
			self::fail( 403, 'يجب إتمام الموافقة المستنيرة أولًا قبل إضافة الحالات.' );
		}
	}

	// ---------------- الحالة العامة ----------------
	public static function h_state( $req ) {
		$u = null;
		if ( is_user_logged_in() && current_user_can( 'younis_enter_data' ) ) {
			$wp = wp_get_current_user();
			$u  = array( 'id' => $wp->ID, 'username' => $wp->user_login, 'display' => $wp->display_name === $wp->user_login ? '' : $wp->display_name,
				'role' => current_user_can( 'younis_manage' ) ? 'admin' : 'entry' );
		}
		return array(
			'needsSetup' => false,
			'user'       => $u,
			'noAccess'   => is_user_logged_in() && ! $u,
			'consent'    => $u ? self::has_consent() : false,
		);
	}

	// ---------------- البوتات ----------------
	private static function bots_dto() {
		global $wpdb;
		$bots = $wpdb->get_results( 'SELECT id, name FROM ' . Younis_DB::t( 'bots' ) . ' ORDER BY pos', ARRAY_A );
		$qa   = $wpdb->get_results( 'SELECT id, bot_id, q, a, tags, confirm, src FROM ' . Younis_DB::t( 'bot_qa' ) . ' ORDER BY pos, id', ARRAY_A );
		$by   = array();
		foreach ( $qa as $x ) {
			$by[ $x['bot_id'] ][] = array( 'id' => (int) $x['id'], 'q' => $x['q'], 'a' => $x['a'], 'tags' => $x['tags'], 'confirm' => (bool) $x['confirm'], 'src' => json_decode( $x['src'], true ) ?: array() );
		}
		$out = array();
		foreach ( $bots as $b ) {
			$out[] = array( 'id' => $b['id'], 'name' => $b['name'], 'qa' => $by[ $b['id'] ] ?? array() );
		}
		return $out;
	}
	public static function h_bots() {
		return array( 'bots' => self::bots_dto() );
	}

	// ---------------- الموافقة ----------------
	public static function h_consent_get() {
		global $wpdb;
		$c = $wpdb->get_row( $wpdb->prepare( 'SELECT version, who, sub, research, findings, at FROM ' . Younis_DB::t( 'consents' ) . ' WHERE user_id = %d', self::me() ), ARRAY_A );
		if ( $c ) {
			$c['at'] = (int) $c['at'];
		}
		return array( 'consent' => $c ?: null );
	}
	public static function h_consent_set( $req ) {
		global $wpdb;
		$c = Younis_Defs::clean_consent( self::body( $req ) );
		// REPLACE يستبدل الصف إن وُجد (المفتاح الأساسي user_id).
		$wpdb->replace( Younis_DB::t( 'consents' ), array(
			'user_id' => self::me(), 'version' => $c['version'], 'who' => $c['who'], 'sub' => $c['sub'],
			'research' => $c['research'], 'findings' => $c['findings'], 'at' => Younis_DB::now_ms(),
		), array( '%d', '%s', '%s', '%s', '%s', '%s', '%d' ) );
		Younis_DB::audit( self::me(), 'consent_given' );
		return array( 'ok' => true );
	}
	public static function h_consent_del() {
		global $wpdb;
		$wpdb->delete( Younis_DB::t( 'consents' ), array( 'user_id' => self::me() ), array( '%d' ) );
		Younis_DB::audit( self::me(), 'consent_withdrawn' );
		return array( 'ok' => true );
	}

	// ---------------- الحالات ----------------
	public static function h_cases() {
		global $wpdb;
		$t = Younis_DB::t( 'cases' );
		if ( current_user_can( 'younis_manage' ) ) {
			$rows = $wpdb->get_results( "SELECT * FROM $t ORDER BY id DESC", ARRAY_A );
		} else {
			$rows = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM $t WHERE owner_id = %d ORDER BY id DESC", self::me() ), ARRAY_A );
		}
		return array( 'cases' => array_map( function ( $r ) {
			return self::case_dto( $r, false );
		}, $rows ) );
	}
	public static function h_case_get( $req ) {
		return array( 'case' => self::case_dto( self::get_case_row( $req['id'] ), true ) );
	}
	public static function h_case_create( $req ) {
		global $wpdb;
		self::require_consent();
		$b     = self::body( $req );
		$draft = ! empty( $b['draft'] );
		$a     = Younis_Defs::clean_case( $b['answers'] ?? null, $draft );
		$now   = Younis_DB::now_ms();
		$wpdb->insert( Younis_DB::t( 'cases' ), array(
			'code' => Younis_DB::next_case_code(), 'owner_id' => self::me(), 'is_draft' => $draft ? 1 : 0, 'is_demo' => 0,
			'answers' => self::json( $a ), 'created_at' => $now, 'updated_at' => $now,
		), array( '%s', '%d', '%d', '%d', '%s', '%d', '%d' ) );
		$id = (int) $wpdb->insert_id;
		Younis_DB::audit( self::me(), 'case_create', 'id=' . $id );
		return array( 'case' => self::case_dto( self::get_case_row( $id ), true ) );
	}
	public static function h_case_update( $req ) {
		global $wpdb;
		$row   = self::get_case_row( $req['id'] );
		$b     = self::body( $req );
		$draft = ! empty( $b['draft'] );
		$a     = Younis_Defs::clean_case( $b['answers'] ?? null, $draft );
		$wpdb->update( Younis_DB::t( 'cases' ), array( 'answers' => self::json( $a ), 'is_draft' => $draft ? 1 : 0, 'updated_at' => Younis_DB::now_ms() ),
			array( 'id' => (int) $row['id'] ), array( '%s', '%d', '%d' ), array( '%d' ) );
		Younis_DB::audit( self::me(), 'case_update', 'id=' . $row['id'] );
		return array( 'case' => self::case_dto( self::get_case_row( $row['id'] ), true ) );
	}
	public static function h_case_delete( $req ) {
		global $wpdb;
		$row = self::get_case_row( $req['id'] );
		$wpdb->delete( Younis_DB::t( 'case_surveys' ), array( 'case_id' => (int) $row['id'] ), array( '%d' ) );
		$wpdb->delete( Younis_DB::t( 'cases' ), array( 'id' => (int) $row['id'] ), array( '%d' ) );
		Younis_DB::audit( self::me(), 'case_delete', $row['code'] );
		return array( 'ok' => true );
	}
	public static function h_survey_save( $req ) {
		global $wpdb;
		$row = self::get_case_row( $req['id'] );
		$sid = (string) $req['sid'];
		$b   = self::body( $req );
		$a   = Younis_Defs::clean_survey( $sid, $b['answers'] ?? null );
		$t   = Younis_DB::t( 'case_surveys' );
		$vals = array( 'answers' => self::json( $a ), 'done' => empty( $b['done'] ) ? 0 : 1, 'updated_at' => Younis_DB::now_ms() );
		$exists = $wpdb->get_var( $wpdb->prepare( "SELECT 1 FROM $t WHERE case_id = %d AND survey_id = %s", (int) $row['id'], $sid ) );
		if ( $exists ) {
			$wpdb->update( $t, $vals, array( 'case_id' => (int) $row['id'], 'survey_id' => $sid ), array( '%s', '%d', '%d' ), array( '%d', '%s' ) );
		} else {
			$wpdb->insert( $t, $vals + array( 'case_id' => (int) $row['id'], 'survey_id' => $sid ), array( '%s', '%d', '%d', '%d', '%s' ) );
		}
		Younis_DB::audit( self::me(), 'survey_save', $row['code'] . '/' . $sid );
		return array( 'case' => self::case_dto( self::get_case_row( $row['id'] ), true ) );
	}

	public static function h_stats() {
		return Younis_Stats::build();
	}

	// ---------------- الحساب ----------------
	public static function h_password( $req ) {
		$b  = self::body( $req );
		$wp = wp_get_current_user();
		if ( ! wp_check_password( (string) ( $b['old'] ?? '' ), $wp->user_pass, $wp->ID ) ) {
			self::fail( 401, 'كلمة المرور الحالية غير صحيحة.' );
		}
		$new = (string) ( $b['password'] ?? '' );
		if ( strlen( $new ) < 8 || strlen( $new ) > 200 ) {
			self::fail( 400, 'كلمة المرور يجب أن تكون من 8 إلى 200 حرف.' );
		}
		wp_set_password( $new, $wp->ID ); // يخرج المستخدم من كل الجلسات، فيحتاج دخولًا جديدًا.
		Younis_DB::audit( $wp->ID, 'password_change' );
		return array( 'ok' => true, 'relogin' => true );
	}
	public static function h_account_delete() {
		if ( current_user_can( 'younis_manage' ) ) {
			self::fail( 400, 'لا يمكن حذف حساب المدير من هنا.' );
		}
		require_once ABSPATH . 'wp-admin/includes/user.php';
		$id = self::me();
		Younis_DB::audit( $id, 'account_delete' );
		wp_delete_user( $id ); // الخطاف delete_user يحذف حالاته وموافقته.
		return array( 'ok' => true );
	}

	// ---------------- التصدير (للمدير، ويُسجَّل) ----------------
	/** هروب خلية CSV + حماية من "حقن الصيغ" في إكسل: خلية تبدأ بـ = + - @ نسبقها بعلامة '. */
	private static function csv_cell( $s ) {
		$s = (string) $s;
		if ( preg_match( '/^[=+\-@\t\r]/', $s ) ) {
			$s = "'" . $s;
		}
		return '"' . str_replace( '"', '""', $s ) . '"';
	}
	private static function csv( $rows ) {
		// BOM في البداية ليفتح إكسل العربية بشكل صحيح.
		return "\xEF\xBB\xBF" . implode( "\r\n", array_map( function ( $r ) {
			return implode( ',', array_map( array( __CLASS__, 'csv_cell' ), $r ) );
		}, $rows ) );
	}
	private static function csv_response( $text, $filename ) {
		$res = new WP_REST_Response( $text, 200 );
		$res->header( 'X-Younis-Raw', '1' );
		$res->header( 'Content-Type', 'text/csv; charset=utf-8' );
		$res->header( 'Content-Disposition', 'attachment; filename="' . $filename . '"' );
		$res->header( 'Cache-Control', 'no-store' );
		return $res;
	}
	public static function h_export_cases() {
		global $wpdb;
		$rows = $wpdb->get_results( 'SELECT code, answers FROM ' . Younis_DB::t( 'cases' ) . ' WHERE is_draft = 0 ORDER BY id', ARRAY_A );
		Younis_DB::audit( self::me(), 'export', 'cases' );
		$qs  = Younis_Defs::all_q();
		$out = array( array_merge( array( 'الرمز' ), array_map( function ( $q ) {
			return $q['label'];
		}, $qs ) ) );
		foreach ( $rows as $r ) {
			$a     = json_decode( $r['answers'], true ) ?: array();
			$line  = array( $r['code'] );
			foreach ( $qs as $q ) {
				$v      = $a[ $q['k'] ] ?? '';
				$line[] = is_array( $v ) ? implode( ' | ', $v ) : $v;
			}
			$out[] = $line;
		}
		return self::csv_response( self::csv( $out ), 'younis-cases.csv' );
	}
	public static function h_export_survey( $req ) {
		global $wpdb;
		$sid = (string) $req['sid'];
		if ( ! in_array( $sid, Younis_Defs::survey_ids(), true ) ) {
			self::fail( 404, 'استبيان غير موجود.' );
		}
		$rows = $wpdb->get_results( $wpdb->prepare( 'SELECT c.code, s.answers FROM ' . Younis_DB::t( 'case_surveys' ) . ' s JOIN ' . Younis_DB::t( 'cases' ) . ' c ON c.id = s.case_id WHERE s.survey_id = %s AND s.done = 1 AND c.is_draft = 0 ORDER BY c.id', $sid ), ARRAY_A );
		$flat = array();
		$keys = array();
		foreach ( $rows as $r ) {
			$f      = Younis_Defs::dev_flat( $sid, json_decode( $r['answers'], true ) ?: array() );
			$flat[] = array( $r['code'], $f );
			foreach ( array_keys( $f ) as $k ) {
				$keys[ $k ] = true;
			}
		}
		$keys = array_keys( $keys );
		$out  = array( array_merge( array( 'الرمز' ), $keys ) );
		foreach ( $flat as $x ) {
			$line = array( $x[0] );
			foreach ( $keys as $k ) {
				$line[] = $x[1][ $k ] ?? '';
			}
			$out[] = $line;
		}
		Younis_DB::audit( self::me(), 'export', 'survey ' . $sid );
		return self::csv_response( self::csv( $out ), 'younis-' . $sid . '.csv' );
	}

	// ---------------- إدارة المستخدمين (للمدير) ----------------
	public static function h_users() {
		global $wpdb;
		$out = array();
		foreach ( get_users( array( 'orderby' => 'ID' ) ) as $u ) {
			if ( ! user_can( $u, 'younis_enter_data' ) ) {
				continue;
			}
			$cases = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM ' . Younis_DB::t( 'cases' ) . ' WHERE owner_id = %d', $u->ID ) );
			$out[] = array( 'id' => $u->ID, 'username' => $u->user_login, 'display' => $u->display_name === $u->user_login ? '' : $u->display_name,
				'role' => user_can( $u, 'younis_manage' ) ? 'admin' : 'entry', 'createdAt' => strtotime( $u->user_registered ) * 1000, 'cases' => $cases );
		}
		return array( 'users' => $out );
	}
	private static function clean_username( $u ) {
		$s = trim( Younis_Defs::str( $u ?? '', 32 ) );
		if ( ! preg_match( '/^[A-Za-z0-9_.-]{3,32}$/', $s ) ) {
			self::fail( 400, 'اسم المستخدم: من 3 إلى 32 حرفًا إنجليزيًا أو أرقامًا (يسمح بـ _ . -).' );
		}
		return $s;
	}
	private static function check_pw( $p ) {
		if ( ! is_string( $p ) || strlen( $p ) < 8 ) {
			self::fail( 400, 'كلمة المرور يجب ألا تقل عن 8 أحرف.' );
		}
		if ( strlen( $p ) > 200 ) {
			self::fail( 400, 'كلمة المرور طويلة جدًا.' );
		}
	}
	public static function h_user_create( $req ) {
		$b        = self::body( $req );
		$username = self::clean_username( $b['username'] ?? '' );
		$display  = trim( Younis_Defs::str( $b['display'] ?? '', 40 ) );
		if ( Younis_Defs::looks_like_pii( $display ) ) {
			self::fail( 400, Younis_Defs::PII_MSG );
		}
		self::check_pw( $b['password'] ?? null );
		if ( username_exists( $username ) ) {
			self::fail( 409, 'اسم المستخدم مستخدم من قبل.' );
		}
		// لا نطلب بريدًا إلكترونيًا عمدًا (لا بيانات تعريفية). الدور: مدخل بيانات.
		$id = wp_insert_user( array(
			'user_login'   => $username,
			'user_pass'    => $b['password'],
			'display_name' => sanitize_text_field( $display ) ?: $username,
			'role'         => 'younis_entry',
		) );
		if ( is_wp_error( $id ) ) {
			self::fail( 400, 'تعذر إنشاء المستخدم: ' . $id->get_error_message() );
		}
		Younis_DB::audit( self::me(), 'user_create', $username );
		return array( 'ok' => true );
	}
	public static function h_user_password( $req ) {
		$b = self::body( $req );
		self::check_pw( $b['password'] ?? null );
		$u = get_userdata( (int) $req['id'] );
		if ( ! $u || ! user_can( $u, 'younis_enter_data' ) ) {
			self::fail( 404, 'المستخدم غير موجود.' );
		}
		wp_set_password( $b['password'], $u->ID ); // يُخرجه من كل جلساته.
		Younis_DB::audit( self::me(), 'password_reset', $u->user_login );
		return array( 'ok' => true );
	}
	public static function h_user_delete( $req ) {
		$u = get_userdata( (int) $req['id'] );
		if ( ! $u || ! user_can( $u, 'younis_enter_data' ) ) {
			self::fail( 404, 'المستخدم غير موجود.' );
		}
		if ( user_can( $u, 'younis_manage' ) ) {
			self::fail( 400, 'لا يمكن حذف المدير من هنا.' );
		}
		require_once ABSPATH . 'wp-admin/includes/user.php';
		Younis_DB::audit( self::me(), 'user_delete', $u->user_login );
		wp_delete_user( $u->ID ); // الخطاف delete_user يحذف حالاته أيضًا.
		return array( 'ok' => true );
	}
	public static function h_audit() {
		global $wpdb;
		$log = $wpdb->get_results( 'SELECT at, username, action, detail FROM ' . Younis_DB::t( 'audit_log' ) . ' ORDER BY id DESC LIMIT 200', ARRAY_A );
		foreach ( $log as &$l ) {
			$l['at'] = (int) $l['at'];
		}
		return array( 'log' => $log );
	}

	// ---------------- البيانات التجريبية ----------------
	public static function h_demo_load() {
		global $wpdb;
		self::require_consent();
		$D   = Younis_Defs::get()['demo'];
		$now = Younis_DB::now_ms();
		$n   = 0;
		foreach ( $D['cases'] as $di => $d ) {
			$at = $now - (int) $d['days'] * 86400000;
			$wpdb->insert( Younis_DB::t( 'cases' ), array(
				'code' => Younis_DB::next_case_code(), 'owner_id' => self::me(), 'is_draft' => 0, 'is_demo' => 1,
				'answers' => self::json( $d['a'] ), 'created_at' => $at, 'updated_at' => $at,
			), array( '%s', '%d', '%d', '%d', '%s', '%d', '%d' ) );
			$id = (int) $wpdb->insert_id;
			// أي استبيانات تُملأ لكل حالة؟ نوزعها بقاعدة di % 10 كي تتفاوت النسب:
			// 7 إلى 9 بلا استبيانات إضافية، والهضمي ينقصه الرقم 6 أيضًا.
			$m     = $di % 10;
			$final = array();
			if ( $m < 7 ) {
				$final[] = 'dev';
			}
			if ( $m < 6 ) {
				$final[] = 'gi';
			}
			if ( $m < 7 ) {
				array_push( $final, 'heart', 'leuk', 'birth', 'sib', 'sleep' );
			}
			foreach ( $final as $sid ) {
				$wpdb->insert( Younis_DB::t( 'case_surveys' ), array(
					'case_id' => $id, 'survey_id' => $sid, 'answers' => self::json( $D['surveys'][ $di ][ $sid ] ), 'done' => 1, 'updated_at' => $at,
				), array( '%d', '%s', '%s', '%d', '%d' ) );
			}
			$n++;
		}
		Younis_DB::audit( self::me(), 'demo_load', (string) $n );
		return array( 'ok' => true, 'added' => $n );
	}
	public static function h_demo_clear() {
		global $wpdb;
		$c  = Younis_DB::t( 'cases' );
		$ids = $wpdb->get_col( "SELECT id FROM $c WHERE is_demo = 1" );
		foreach ( $ids as $id ) {
			$wpdb->delete( Younis_DB::t( 'case_surveys' ), array( 'case_id' => (int) $id ), array( '%d' ) );
		}
		$wpdb->query( "DELETE FROM $c WHERE is_demo = 1" );
		Younis_DB::audit( self::me(), 'demo_clear', (string) count( $ids ) );
		return array( 'ok' => true, 'removed' => count( $ids ) );
	}

	// ---------------- تدريب البوتات ----------------
	private static function bot_exists( $id ) {
		global $wpdb;
		return (bool) $wpdb->get_var( $wpdb->prepare( 'SELECT 1 FROM ' . Younis_DB::t( 'bots' ) . ' WHERE id = %s', $id ) );
	}
	public static function h_qa_add( $req ) {
		global $wpdb;
		$bot = (string) $req['id'];
		if ( ! self::bot_exists( $bot ) ) {
			self::fail( 404, 'بوت غير موجود.' );
		}
		$x   = Younis_Defs::clean_qa( self::body( $req ) );
		$pos = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COALESCE(MAX(pos),0)+1 FROM ' . Younis_DB::t( 'bot_qa' ) . ' WHERE bot_id = %s', $bot ) );
		Younis_DB::insert_qa( $bot, $x, $pos );
		Younis_DB::audit( self::me(), 'qa_add', $bot );
		return array( 'ok' => true );
	}
	public static function h_qa_edit( $req ) {
		global $wpdb;
		$x = Younis_Defs::clean_qa( self::body( $req ) );
		$t = Younis_DB::t( 'bot_qa' );
		if ( ! $wpdb->get_var( $wpdb->prepare( "SELECT 1 FROM $t WHERE id = %d", (int) $req['id'] ) ) ) {
			self::fail( 404, 'السؤال غير موجود.' );
		}
		$wpdb->update( $t, array( 'q' => $x['q'], 'a' => $x['a'], 'tags' => $x['tags'], 'confirm' => $x['confirm'], 'src' => self::json( $x['src'] ) ),
			array( 'id' => (int) $req['id'] ), array( '%s', '%s', '%s', '%d', '%s' ), array( '%d' ) );
		Younis_DB::audit( self::me(), 'qa_edit', (string) $req['id'] );
		return array( 'ok' => true );
	}
	public static function h_qa_delete( $req ) {
		global $wpdb;
		$wpdb->delete( Younis_DB::t( 'bot_qa' ), array( 'id' => (int) $req['id'] ), array( '%d' ) );
		Younis_DB::audit( self::me(), 'qa_delete', (string) $req['id'] );
		return array( 'ok' => true );
	}
	public static function h_bots_export() {
		$bots = array();
		foreach ( self::bots_dto() as $b ) {
			$bots[] = array( 'id' => $b['id'], 'name' => $b['name'], 'qa' => array_map( function ( $x ) {
				return array( 'q' => $x['q'], 'a' => $x['a'], 'tags' => $x['tags'], 'confirm' => $x['confirm'], 'src' => $x['src'] );
			}, $b['qa'] ) );
		}
		return array( 'app' => 'younis-ai', 'version' => 3, 'bots' => $bots );
	}
	/** الاستيراد يستبدل أسئلة البوتات المذكورة (البوت غير المذكور يبقى كما هو). */
	public static function h_bots_import( $req ) {
		global $wpdb;
		$body = $req->get_json_params();
		$bots = ( is_array( $body ) && isset( $body['bots'] ) ) ? $body['bots'] : $body;
		if ( ! is_array( $bots ) ) {
			self::fail( 400, 'ملف غير صالح.' );
		}
		$clean = array();
		foreach ( $bots as $b ) {
			if ( ! is_array( $b ) || ! isset( $b['id'] ) || ! is_string( $b['id'] ) || ! isset( $b['qa'] ) || ! is_array( $b['qa'] ) ) {
				self::fail( 400, 'ملف غير صالح.' );
			}
			if ( ! self::bot_exists( $b['id'] ) ) {
				self::fail( 400, 'بوت غير معروف في الملف: ' . mb_substr( $b['id'], 0, 30 ) );
			}
			$clean[] = array( 'id' => $b['id'], 'qa' => array_map( array( 'Younis_Defs', 'clean_qa' ), $b['qa'] ) );
		}
		foreach ( $clean as $b ) {
			$wpdb->delete( Younis_DB::t( 'bot_qa' ), array( 'bot_id' => $b['id'] ), array( '%s' ) );
			foreach ( $b['qa'] as $i => $x ) {
				Younis_DB::insert_qa( $b['id'], $x, $i );
			}
		}
		Younis_DB::audit( self::me(), 'bots_import', (string) count( $clean ) );
		return array( 'ok' => true );
	}
	/** يعيد كل البوتات إلى الإجابات الأصلية المرفقة مع الإضافة. */
	public static function h_bots_reset() {
		global $wpdb;
		$wpdb->query( 'DELETE FROM ' . Younis_DB::t( 'bot_qa' ) );
		$wpdb->query( 'DELETE FROM ' . Younis_DB::t( 'bots' ) );
		Younis_DB::seed_bots( true );
		Younis_DB::audit( self::me(), 'bots_reset' );
		return array( 'ok' => true );
	}
}
