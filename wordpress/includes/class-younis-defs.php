<?php
/**
 * =====================================================================
 * ملف: includes/class-younis-defs.php
 * الغرض: تحميل تعريفات الأسئلة من data/definitions.json، والتحقق من
 * الإجابات القادمة من المتصفح قبل حفظها، وحساب نسب الاكتمال.
 *
 * لماذا نتحقق في الخادم؟ لأن أي شخص يستطيع إرسال طلب مباشر دون استخدام
 * الواجهة. فالخادم لا يثق بما يصله: يقبل المفاتيح المعروفة فقط، والقيم
 * الموجودة ضمن الخيارات فقط، وأطوالًا معقولة، ويرفض البيانات الشخصية
 * في أي نص حر.
 * =====================================================================
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** خطأ تحقق يحمل رسالة عربية تُعرض للمستخدم كما هي. */
class Younis_Error extends Exception {
	public $status;
	public function __construct( $msg, $status = 400 ) {
		parent::__construct( $msg );
		$this->status = $status;
	}
}

class Younis_Defs {
	const YES = 'نعم';
	const PII_MSG = 'لا تكتب أرقام هواتف أو أرقامًا قومية أو بريدًا أو روابط. هذا النظام لا يقبل بيانات تعريفية.';

	private static $defs = null;

	/** يقرأ ملف التعريفات مرة واحدة ويحتفظ به في الذاكرة. */
	public static function get() {
		if ( null === self::$defs ) {
			$raw        = file_get_contents( YOUNIS_DIR . 'data/definitions.json' );
			self::$defs = json_decode( $raw, true );
		}
		return self::$defs;
	}

	public static function bad( $msg ) {
		throw new Younis_Error( $msg, 400 );
	}

	// -----------------------------------------------------------------
	// فحص البيانات الشخصية في النص الحر.
	// نحوّل الأرقام العربية والفارسية إلى لاتينية، ثم نرفض النص إن احتوى
	// 9 أرقام أو أكثر (هاتف/رقم قومي) أو شكل بريد أو رابط.
	// هذا فحص مساعد وليس ضمانًا كاملًا (مثلًا لا يلتقط رقمًا مكتوبًا بالحروف).
	// -----------------------------------------------------------------
	public static function norm_digits( $s ) {
		$s = (string) $s;
		$ar = array( '٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩' );
		$fa = array( '۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹' );
		$s  = str_replace( $ar, range( 0, 9 ), $s );
		return str_replace( $fa, range( 0, 9 ), $s );
	}

	public static function looks_like_pii( $s ) {
		$t      = self::norm_digits( $s );
		$digits = preg_replace( '/[\s\-.()+]/u', '', $t );
		if ( preg_match( '/\d{9,}/', $digits ) ) {
			return true;
		}
		if ( preg_match( '/\S+@\S+\.\S+/u', $t ) ) {
			return true;
		}
		if ( preg_match( '#https?://#i', $t ) ) {
			return true;
		}
		return false;
	}

	/** نص بطول محدود، وإلا خطأ. mb_strlen لأن العربية متعددة البايتات. */
	public static function str( $v, $max ) {
		if ( ! is_string( $v ) ) {
			self::bad( 'قيمة غير صالحة.' );
		}
		if ( mb_strlen( $v ) > $max ) {
			self::bad( 'النص أطول من المسموح.' );
		}
		return $v;
	}

	// -----------------------------------------------------------------
	// أدوات الأسئلة
	// -----------------------------------------------------------------
	/** كل أسئلة الاستبيان الصحي الأساسي في قائمة واحدة. */
	public static function all_q() {
		$out = array();
		foreach ( self::get()['case']['steps'] as $s ) {
			foreach ( $s['qs'] as $q ) {
				$out[] = $q;
			}
		}
		return $out;
	}

	/** أسئلة استبيان إضافي في قائمة واحدة. */
	public static function survey_qs( $sid ) {
		$out = array();
		foreach ( self::get()['surveys'][ $sid ]['steps'] as $s ) {
			foreach ( $s['qs'] as $q ) {
				$out[] = $q;
			}
		}
		return $out;
	}

	public static function survey_ids() {
		return self::get()['sv_ids'];
	}

	/** هل السؤال ظاهر؟ الشرط بسيط: إجابة سؤال آخر تساوي قيمة معينة. */
	public static function visible( $q, $a ) {
		if ( empty( $q['showIf'] ) ) {
			return true;
		}
		$k = $q['showIf']['k'];
		return isset( $a[ $k ] ) && $a[ $k ] === $q['showIf']['v'];
	}

	private static function has_val( $v ) {
		return is_array( $v ) ? count( $v ) > 0 : ( isset( $v ) && '' !== $v && false !== $v );
	}

	/** نسبة اكتمال الحالة. */
	public static function complete( $a ) {
		$qs   = array_values( array_filter( self::all_q(), function ( $q ) use ( $a ) {
			return self::visible( $q, $a );
		} ) );
		$done = 0;
		foreach ( $qs as $q ) {
			if ( self::has_val( $a[ $q['k'] ] ?? null ) ) {
				$done++;
			}
		}
		return $qs ? (int) round( 100 * $done / count( $qs ) ) : 0;
	}

	/** الأسئلة الإجبارية الظاهرة التي لم تُجب. */
	public static function missing_req( $a ) {
		$out = array();
		foreach ( self::all_q() as $q ) {
			if ( ! empty( $q['req'] ) && self::visible( $q, $a ) && ! self::has_val( $a[ $q['k'] ] ?? null ) ) {
				$out[] = $q;
			}
		}
		return $out;
	}

	/** مفتاح خلية داخل جدول: السؤال|رقم الصف|العمود. */
	public static function gk( $k, $i, $c ) {
		return $k . '|' . $i . '|' . $c;
	}

	private static function grid_done( $q, $a ) {
		foreach ( $a as $key => $val ) {
			if ( 0 === strpos( (string) $key, $q['k'] . '|' ) && $val ) {
				return true;
			}
		}
		return false;
	}

	public static function dev_answered( $q, $a ) {
		if ( 'note' === $q['t'] ) {
			return false;
		}
		if ( 'grid' === $q['t'] ) {
			return self::grid_done( $q, $a );
		}
		return self::has_val( $a[ $q['k'] ] ?? null );
	}

	/** نسبة اكتمال استبيان إضافي. */
	public static function dev_complete( $sid, $a ) {
		$qs = array_values( array_filter( self::survey_qs( $sid ), function ( $q ) use ( $a ) {
			return 'note' !== $q['t'] && self::visible( $q, $a );
		} ) );
		if ( ! $qs ) {
			return 0;
		}
		$n = 0;
		foreach ( $qs as $q ) {
			if ( self::dev_answered( $q, $a ) ) {
				$n++;
			}
		}
		return (int) round( 100 * $n / count( $qs ) );
	}

	/** يسطّح إجابات استبيان إلى أعمدة بسيطة لملف CSV. */
	public static function dev_flat( $sid, $a ) {
		$o = array();
		foreach ( self::survey_qs( $sid ) as $q ) {
			if ( 'grid' === $q['t'] ) {
				foreach ( $q['rows'] as $i => $r ) {
					$parts = array();
					foreach ( $q['cols'] as $c ) {
						$v = $a[ self::gk( $q['k'], $i, $c['k'] ) ] ?? '';
						if ( '' !== $v ) {
							$parts[] = $v;
						}
					}
					if ( $parts ) {
						$o[ $q['label'] . ' / ' . $r ] = implode( ' · ', $parts );
					}
				}
			} elseif ( 'note' !== $q['t'] ) {
				$v = $a[ $q['k'] ] ?? '';
				$t = is_array( $v ) ? implode( ' | ', $v ) : (string) $v;
				if ( '' !== $t ) {
					$o[ $q['label'] ] = $t;
				}
			}
		}
		return $o;
	}

	// -----------------------------------------------------------------
	// تنظيف إجابات الاستبيان الصحي الأساسي. $draft=true: مسودة، فلا نطلب الإلزامي.
	// -----------------------------------------------------------------
	public static function clean_case( $input, $draft ) {
		if ( ! is_array( $input ) || ( array() !== $input && array_keys( $input ) === range( 0, count( $input ) - 1 ) ) ) {
			self::bad( 'إجابات غير صالحة.' );
		}
		$by  = array();
		foreach ( self::all_q() as $q ) {
			$by[ $q['k'] ] = $q;
		}
		$out = array();
		foreach ( $input as $k => $v ) {
			$k = (string) $k;
			if ( ! isset( $by[ $k ] ) ) {
				self::bad( 'سؤال غير معروف: ' . mb_substr( $k, 0, 30 ) );
			}
			$q = $by[ $k ];
			if ( 'check' === $q['t'] ) {
				if ( ! is_array( $v ) ) {
					self::bad( 'إجابة غير صالحة.' );
				}
				foreach ( $v as $x ) {
					if ( ! is_string( $x ) || ! in_array( $x, $q['opts'], true ) ) {
						self::bad( 'اختيار غير موجود ضمن الخيارات.' );
					}
				}
				if ( $v ) {
					$out[ $k ] = array_values( array_unique( $v ) );
				}
			} elseif ( 'num' === $q['t'] ) {
				$s = trim( self::norm_digits( self::str( is_int( $v ) ? (string) $v : $v, 6 ) ) );
				if ( '' === $s ) {
					continue;
				}
				if ( ! preg_match( '/^\d{1,3}$/', $s ) || (int) $s > 120 ) {
					self::bad( 'العمر يجب أن يكون رقمًا من 0 إلى 120.' );
				}
				$out[ $k ] = $s;
			} else { // radio أو select
				$s = self::str( $v, 300 );
				if ( '' === $s ) {
					continue;
				}
				if ( ! in_array( $s, $q['opts'], true ) ) {
					self::bad( 'اختيار غير موجود ضمن الخيارات.' );
				}
				$out[ $k ] = $s;
			}
		}
		// نحذف إجابات الأسئلة التي لم تعد ظاهرة.
		foreach ( self::all_q() as $q ) {
			if ( ! self::visible( $q, $out ) ) {
				unset( $out[ $q['k'] ] );
			}
		}
		if ( ! $draft ) {
			$miss = self::missing_req( $out );
			if ( $miss ) {
				self::bad( 'أكمل الأسئلة المطلوبة: ' . implode( '، ', array_map( function ( $m ) {
					return $m['label'];
				}, $miss ) ) );
			}
		}
		return $out;
	}

	// -----------------------------------------------------------------
	// تنظيف إجابات استبيان إضافي (dev, gi, heart, ...).
	// -----------------------------------------------------------------
	public static function clean_survey( $sid, $input ) {
		if ( ! in_array( $sid, self::survey_ids(), true ) ) {
			self::bad( 'استبيان غير معروف.' );
		}
		if ( ! is_array( $input ) || ( array() !== $input && array_keys( $input ) === range( 0, count( $input ) - 1 ) ) ) {
			self::bad( 'إجابات غير صالحة.' );
		}
		$qs      = self::survey_qs( $sid );
		$allowed = array();
		foreach ( $qs as $q ) {
			if ( 'note' === $q['t'] ) {
				continue;
			}
			if ( 'grid' === $q['t'] ) {
				foreach ( $q['rows'] as $i => $_r ) {
					foreach ( $q['cols'] as $c ) {
						$allowed[ self::gk( $q['k'], $i, $c['k'] ) ] = array( $q, $c );
					}
				}
			} else {
				$allowed[ $q['k'] ] = array( $q, null );
			}
		}
		$out = array();
		foreach ( $input as $k => $v ) {
			$k = (string) $k;
			if ( ! isset( $allowed[ $k ] ) ) {
				self::bad( 'سؤال غير معروف في الاستبيان.' );
			}
			list( $q, $c ) = $allowed[ $k ];
			if ( $c ) { // خلية داخل جدول
				$s = self::str( $v, 120 );
				if ( '' === $s ) {
					continue;
				}
				if ( 'sel' === $c['kind'] ) {
					if ( ! in_array( $s, $c['opts'], true ) ) {
						self::bad( 'اختيار غير موجود ضمن الخيارات.' );
					}
				} elseif ( self::looks_like_pii( $s ) ) {
					self::bad( self::PII_MSG );
				}
				$out[ $k ] = sanitize_text_field( $s );
			} elseif ( 'check' === $q['t'] ) {
				if ( ! is_array( $v ) ) {
					self::bad( 'إجابة غير صالحة.' );
				}
				foreach ( $v as $x ) {
					if ( ! is_string( $x ) || ! in_array( $x, $q['opts'], true ) ) {
						self::bad( 'اختيار غير موجود ضمن الخيارات.' );
					}
				}
				if ( $v ) {
					$out[ $k ] = array_values( array_unique( $v ) );
				}
			} elseif ( 'radio' === $q['t'] ) {
				$s = self::str( $v, 300 );
				if ( '' === $s ) {
					continue;
				}
				if ( ! in_array( $s, $q['opts'], true ) ) {
					self::bad( 'اختيار غير موجود ضمن الخيارات.' );
				}
				$out[ $k ] = $s;
			} elseif ( 'num' === $q['t'] ) {
				$s = trim( self::norm_digits( self::str( is_int( $v ) ? (string) $v : $v, 8 ) ) );
				if ( '' === $s ) {
					continue;
				}
				if ( ! preg_match( '/^\d{1,4}$/', $s ) || (int) $s > 1200 ) {
					self::bad( 'أدخل رقمًا صحيحًا.' );
				}
				$out[ $k ] = $s;
			} elseif ( 'text' === $q['t'] ) {
				$s = self::str( $v, 80 );
				if ( '' === $s ) {
					continue;
				}
				if ( self::looks_like_pii( $s ) ) {
					self::bad( self::PII_MSG );
				}
				$out[ $k ] = sanitize_text_field( $s );
			}
		}
		// نحذف إجابات الأسئلة المخفية حاليًا.
		foreach ( $qs as $q ) {
			if ( ! self::visible( $q, $out ) ) {
				if ( 'grid' === $q['t'] ) {
					foreach ( array_keys( $out ) as $key ) {
						if ( 0 === strpos( (string) $key, $q['k'] . '|' ) ) {
							unset( $out[ $key ] );
						}
					}
				} else {
					unset( $out[ $q['k'] ] );
				}
			}
		}
		return $out;
	}

	// -----------------------------------------------------------------
	// الموافقة المستنيرة. نفس منطق الخطوات الذي تستعمله الواجهة.
	// الأحرف الأولى (init) تُفحص ثم تُهمل ولا تُخزَّن إطلاقًا.
	// -----------------------------------------------------------------
	public static function consent_steps( $a ) {
		$c = self::get()['consent'];
		$s = array( 'info', 'who' );
		if ( ( $a['who'] ?? '' ) === $c['carer'] && ( $a['sub'] ?? '' ) === $c['subs'][1] ) {
			$s[] = 'assent';
		}
		if ( ( $a['who'] ?? '' ) === $c['carer'] ) {
			$s[] = 'permit';
		}
		$s[] = 'terms';
		$s[] = 'sign';
		return $s;
	}

	private static function consent_stop( $step, $a ) {
		if ( 'assent' === $step ) {
			if ( ( $a['explained'] ?? '' ) === 'لا' ) {
				return 'يجب شرح السجل لطفلك ليفهم الغرض منه قبل المتابعة.';
			}
			if ( ( $a['assent'] ?? '' ) === 'لا، لا يوافق' ) {
				return 'لا يمكن التسجيل إذا لم يوافق الطفل على الانضمام.';
			}
		}
		if ( 'permit' === $step ) {
			if ( ( $a['perm'] ?? '' ) === 'لا' ) {
				return 'لا يمكن التسجيل دون إذن وليّ الأمر.';
			}
			if ( ( $a['custody'] ?? '' ) === 'نعم' && ( $a['other'] ?? '' ) === 'لا' ) {
				return 'عند وجود حضانة قانونية مشتركة يلزم إبلاغ الوالد أو الوصي الآخر وموافقته قبل التسجيل.';
			}
		}
		if ( 'terms' === $step && ( $a['terms'] ?? '' ) === 'لا' ) {
			return 'لا يمكن الانضمام إلى السجل دون الموافقة على الشروط والأحكام.';
		}
		return null;
	}

	private static function consent_missing( $step, $a ) {
		$c = self::get()['consent'];
		if ( 'who' === $step ) {
			return empty( $a['who'] ) || ( $a['who'] === $c['carer'] && empty( $a['sub'] ) );
		}
		if ( 'assent' === $step ) {
			return empty( $a['explained'] ) || empty( $a['assent'] );
		}
		if ( 'permit' === $step ) {
			$u = isset( $a['und'] ) && is_array( $a['und'] ) ? $a['und'] : array();
			return count( $u ) < count( $c['understand'] ) || empty( $a['perm'] ) || empty( $a['custody'] )
				|| ( 'نعم' === $a['custody'] && empty( $a['other'] ) );
		}
		if ( 'terms' === $step ) {
			return empty( $a['terms'] ) || empty( $a['research'] ) || empty( $a['findings'] );
		}
		if ( 'sign' === $step ) {
			return ! preg_match( '/^[^\d]{1,8}$/u', trim( (string) ( $a['init'] ?? '' ) ) );
		}
		return false;
	}

	public static function clean_consent( $input ) {
		$c = self::get()['consent'];
		if ( ! is_array( $input ) ) {
			self::bad( 'بيانات الموافقة غير صالحة.' );
		}
		$a = array();
		foreach ( array( 'who', 'sub', 'explained', 'assent', 'perm', 'custody', 'other', 'terms', 'research', 'findings', 'init' ) as $k ) {
			if ( isset( $input[ $k ] ) ) {
				$a[ $k ] = self::str( $input[ $k ], 400 );
			}
		}
		if ( isset( $input['und'] ) ) {
			if ( ! is_array( $input['und'] ) ) {
				self::bad( 'بيانات الموافقة غير صالحة.' );
			}
			$a['und'] = array_values( array_filter( $input['und'], function ( $x ) use ( $c ) {
				return is_string( $x ) && in_array( $x, $c['understand'], true );
			} ) );
		}
		if ( ! isset( $a['who'] ) || ! in_array( $a['who'], array( $c['self'], $c['carer'] ), true ) ) {
			self::bad( 'اختر من الذي يريد الانضمام.' );
		}
		if ( $a['who'] === $c['carer'] && ( ! isset( $a['sub'] ) || ! in_array( $a['sub'], $c['subs'], true ) ) ) {
			self::bad( 'اختر صفتك كولي أمر أو مقدم رعاية.' );
		}
		foreach ( self::consent_steps( $a ) as $step ) {
			$stop = self::consent_stop( $step, $a );
			if ( $stop ) {
				self::bad( $stop );
			}
			if ( self::consent_missing( $step, $a ) ) {
				self::bad( 'أكمل كل خطوات الموافقة.' );
			}
		}
		return array(
			'version'  => $c['version'],
			'who'      => $a['who'],
			'sub'      => $a['who'] === $c['carer'] ? $a['sub'] : null,
			'research' => sanitize_text_field( $a['research'] ),
			'findings' => sanitize_text_field( $a['findings'] ),
		);
	}

	// -----------------------------------------------------------------
	// سؤال وجواب للبوت (من لوحة التدريب).
	// -----------------------------------------------------------------
	public static function clean_qa( $b ) {
		if ( ! is_array( $b ) ) {
			self::bad( 'بيانات غير صالحة.' );
		}
		$q = trim( self::str( $b['q'] ?? '', 400 ) );
		$a = trim( self::str( $b['a'] ?? '', 6000 ) );
		if ( '' === $q || '' === $a ) {
			self::bad( 'السؤال والإجابة مطلوبان.' );
		}
		$tags = self::str( $b['tags'] ?? '', 300 );
		$src  = array();
		foreach ( ( isset( $b['src'] ) && is_array( $b['src'] ) ) ? $b['src'] : array() as $s ) {
			$name = trim( self::str( is_array( $s ) ? ( $s['name'] ?? '' ) : '', 200 ) );
			$url  = trim( self::str( is_array( $s ) ? ( $s['url'] ?? '' ) : '', 500 ) );
			if ( '' === $name && '' === $url ) {
				continue;
			}
			// نقبل http/https فقط، لمنع روابط javascript: الخبيثة.
			if ( ! preg_match( '#^https?://#i', $url ) || '' === $name ) {
				self::bad( 'كل مصدر يحتاج اسمًا ورابطًا يبدأ بـ http أو https.' );
			}
			$src[] = array( 'name' => sanitize_text_field( $name ), 'url' => esc_url_raw( $url ) );
		}
		return array(
			'q'       => sanitize_text_field( $q ),
			'a'       => sanitize_textarea_field( $a ), // يحافظ على أسطر الإجابة ويزيل وسوم HTML.
			'tags'    => sanitize_text_field( $tags ),
			'confirm' => empty( $b['confirm'] ) ? 0 : 1,
			'src'     => $src,
		);
	}
}
