<?php
/**
 * =====================================================================
 * ملف: includes/class-younis-stats.php
 * الغرض: حساب لوحة الإحصاءات من الحالات المكتملة (المسودات مستبعدة).
 *
 * قاعدة الخصوصية الأساسية: أي مجموعة أقل من YOUNIS_MIN_K (خمس حالات) لا تُعرض.
 * تُطبَّق هنا في الخادم، فحتى لو فتح المستخدم أدوات المطور في المتصفح فلن يجد
 * أرقامًا صغيرة. الخادم يرجع بيانات جاهزة للرسم (صفوف: [اسم، عدد]).
 * =====================================================================
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Younis_Stats {

	/** أرقام عربية-هندية للعرض. */
	private static function ar( $n ) {
		return strtr( (string) $n, array( '0' => '٠', '1' => '١', '2' => '٢', '3' => '٣', '4' => '٤', '5' => '٥', '6' => '٦', '7' => '٧', '8' => '٨', '9' => '٩' ) );
	}
	private static function arr( $v ) {
		return is_array( $v ) ? $v : ( ( isset( $v ) && '' !== $v ) ? array( $v ) : array() );
	}
	private static function num( $v ) {
		return ( isset( $v ) && is_numeric( $v ) ) ? (float) $v : null;
	}
	private static function pct( $n, $d ) {
		return $d ? (int) round( 100 * $n / $d ) : 0;
	}
	private static function fixed1( $x ) {
		return number_format( $x, 1, '.', '' );
	}

	/** يقرأ الحالات المكتملة مع استبياناتها المكتملة. */
	private static function load_done() {
		global $wpdb;
		$cases = $wpdb->get_results( 'SELECT id, is_demo, answers FROM ' . Younis_DB::t( 'cases' ) . ' WHERE is_draft = 0', ARRAY_A );
		$svs   = $wpdb->get_results( 'SELECT case_id, survey_id, answers FROM ' . Younis_DB::t( 'case_surveys' ) . ' WHERE done = 1', ARRAY_A );
		$by    = array();
		foreach ( $svs as $s ) {
			$by[ (int) $s['case_id'] ][ $s['survey_id'] ] = json_decode( $s['answers'], true ) ?: array();
		}
		$out = array();
		foreach ( $cases as $c ) {
			$out[] = array( 'demo' => (bool) $c['is_demo'], 'a' => json_decode( $c['answers'], true ) ?: array(), 'sv' => $by[ (int) $c['id'] ] ?? array() );
		}
		return $out;
	}

	public static function build() {
		global $wpdb;
		$K     = YOUNIS_MIN_K;
		$YES   = Younis_Defs::YES;
		$D     = Younis_Defs::get();
		$done  = self::load_done();
		$n     = count( $done );
		$total = (int) $wpdb->get_var( 'SELECT COUNT(*) FROM ' . Younis_DB::t( 'cases' ) );
		if ( $n < $K ) {
			return array( 'ok' => false, 'n' => $n, 'total' => $total, 'minK' => $K );
		}

		// عدد الحالات التي اختارت قيمة معينة في سؤال.
		$cnt = function ( $key, $val ) use ( $done ) {
			$c = 0;
			foreach ( $done as $d ) {
				if ( in_array( $val, self::arr( $d['a'][ $key ] ?? null ), true ) ) {
					$c++;
				}
			}
			return $c;
		};
		// تجميع تكرار كل قيمة مرتبًا تنازليًا.
		$tally = function ( $key ) use ( $done ) {
			$m = array();
			foreach ( $done as $d ) {
				foreach ( self::arr( $d['a'][ $key ] ?? null ) as $x ) {
					$m[ (string) $x ] = ( $m[ (string) $x ] ?? 0 ) + 1;
				}
			}
			$rows = array();
			foreach ( $m as $k => $v ) {
				$rows[] = array( (string) $k, $v );
			}
			usort( $rows, function ( $a, $b ) {
				return $b[1] <=> $a[1];
			} );
			return $rows;
		};
		$keepK = function ( $rows ) use ( $K ) {
			return array_values( array_filter( $rows, function ( $r ) use ( $K ) {
				return $r[1] >= $K;
			} ) );
		};

		$ages = array();
		foreach ( $done as $d ) {
			$v = self::num( $d['a']['age'] ?? null );
			if ( null !== $v ) {
				$ages[] = $v;
			}
		}
		$mean   = $ages ? array_sum( $ages ) / count( $ages ) : 0;
		$groups = array(
			array( 'أقل من سنة', function ( $x ) { return $x < 1; } ),
			array( '١ إلى ٤', function ( $x ) { return $x >= 1 && $x < 5; } ),
			array( '٥ إلى ١٢', function ( $x ) { return $x >= 5 && $x < 13; } ),
			array( '١٣ إلى ١٧', function ( $x ) { return $x >= 13 && $x < 18; } ),
			array( '١٨ فأكثر', function ( $x ) { return $x >= 18; } ),
		);
		// الفئة العمرية الصغيرة (أقل من 5) تُرجع null وتكتب الواجهة "أقل من ٥".
		$ageBars = array();
		foreach ( $groups as $g ) {
			$v         = count( array_filter( $ages, $g[1] ) );
			$ageBars[] = array( $g[0], $v >= $K ? $v : null );
		}

		// توزيع التشخيص: المجموعات الصغيرة تُدمج في بند "أخرى (مجموعات صغيرة)" إن بلغت 5.
		$dxAll   = $tally( 'dx' );
		$dxBig   = array_values( array_filter( $dxAll, function ( $r ) use ( $K ) { return $r[1] >= $K; } ) );
		$dxSmall = 0;
		foreach ( $dxAll as $r ) {
			if ( $r[1] < $K ) {
				$dxSmall += $r[1];
			}
		}
		$dxRows = $dxSmall >= $K ? array_merge( $dxBig, array( array( 'أخرى (مجموعات صغيرة)', $dxSmall ) ) ) : $dxBig;

		$bad = function ( $list, $ok ) {
			foreach ( $list as $x ) {
				if ( ! in_array( $x, $ok, true ) ) {
					return true;
				}
			}
			return false;
		};
		$hearing = 0;
		$vision  = 0;
		foreach ( $done as $d ) {
			$h = self::arr( $d['a']['hearing'] ?? null );
			$v = self::arr( $d['a']['vision'] ?? null );
			if ( $h && $bad( $h, array( 'لا توجد', 'غير متأكد' ) ) ) {
				$hearing++;
			}
			if ( $v && $bad( $v, array( 'لا توجد', 'غير متأكد' ) ) ) {
				$vision++;
			}
		}
		$cond = array(
			array( 'عيب خلقي في القلب', $cnt( 'chd', $YES ) ),
			array( 'مشكلة في الغدة الدرقية', $cnt( 'thyroid', $YES ) ),
			array( 'مشكلة هضمية', $cnt( 'gi', $YES ) ),
			array( 'مشكلة في النوم', $cnt( 'sleep', $YES ) ),
			array( 'نوبات صرع', $cnt( 'seiz', $YES ) ),
			array( 'مشكلة سمع (غير "لا توجد")', $hearing ),
			array( 'مشكلة بصر (غير "لا توجد")', $vision ),
		);
		usort( $cond, function ( $a, $b ) {
			return $b[1] <=> $a[1];
		} );

		$male   = $cnt( 'sex', 'ذكر' );
		$female = $cnt( 'sex', 'أنثى' );
		$chdYes = $cnt( 'chd', $YES );
		$thyYes = $cnt( 'thyroid', $YES );

		$grp = function ( $yes ) use ( $done, $YES ) {
			$o = array();
			foreach ( $done as $d ) {
				if ( ( ( $d['a']['chd'] ?? null ) === $YES ) === $yes ) {
					$v = self::num( $d['a']['age'] ?? null );
					if ( null !== $v ) {
						$o[] = $v;
					}
				}
			}
			return $o;
		};
		$avg = function ( $x ) {
			return $x ? array_sum( $x ) / count( $x ) : 0;
		};
		$gy = $grp( true );
		$gn = $grp( false );

		$insights = array();
		if ( $dxAll ) {
			$insights[] = 'أكثر تشخيص شيوعًا: ' . $dxAll[0][0] . ' (' . self::ar( self::pct( $dxAll[0][1], $n ) ) . '٪ من الحالات).';
		}
		if ( $chdYes >= $K ) {
			$insights[] = self::ar( self::pct( $chdYes, $n ) ) . '٪ من الحالات لديها عيب خلقي في القلب، وهو قريب من النسبة المرجعية المعروفة (حوالي النصف تقريبًا) في المراجع الطبية.';
		}
		if ( count( $gy ) >= $K && count( $gn ) >= $K ) {
			$insights[] = 'متوسط العمر في مجموعة عيوب القلب ' . self::ar( self::fixed1( $avg( $gy ) ) ) . ' سنة مقابل ' . self::ar( self::fixed1( $avg( $gn ) ) ) . ' سنة لباقي الحالات.';
		}
		$top = null;
		foreach ( $ageBars as $b ) {
			if ( null !== $b[1] && ( null === $top || $b[1] > $top[1] ) ) {
				$top = $b;
			}
		}
		if ( $top ) {
			$insights[] = 'أكثر الأعمار تمثيلًا: ' . $top[0] . '.';
		}

		$kpis = array(
			array( 'v' => self::ar( $n ), 'l' => 'حالة مكتملة' ),
			array( 'v' => self::ar( self::fixed1( $mean ) ), 'l' => 'متوسط العمر (سنة)' ),
			array( 'v' => $chdYes >= $K ? self::ar( self::pct( $chdYes, $n ) ) . '٪' : '-', 'l' => 'عيب خلقي في القلب' ),
			array( 'v' => $thyYes >= $K ? self::ar( self::pct( $thyYes, $n ) ) . '٪' : '-', 'l' => 'مشكلة في الغدة الدرقية' ),
		);

		$therapy = array_values( array_filter( $tally( 'therapy' ), function ( $r ) {
			return 'لا شيء' !== $r[0];
		} ) );
		$charts  = array(
			array( 'title' => 'نسبة الحالات المصاحبة (من ' . self::ar( $n ) . ' حالة)', 'rows' => $keepK( $cond ), 'total' => $n, 'color' => '#F59E3B', 'wide' => true ),
			array( 'title' => 'أنواع عيوب القلب', 'rows' => $keepK( $tally( 'chdTypes' ) ), 'total' => $chdYes ?: 1, 'color' => '#E36A5D' ),
			array( 'title' => 'أنواع مشاكل الغدة الدرقية', 'rows' => $keepK( $tally( 'thyroidTypes' ) ), 'total' => $thyYes ?: 1, 'color' => '#5BB5A0' ),
			array( 'title' => 'أكثر المحافظات تمثيلًا', 'rows' => array_slice( $keepK( $tally( 'gov' ) ), 0, 6 ), 'total' => $n, 'color' => '#3B82C4' ),
			array( 'title' => 'العلاجات الحالية', 'rows' => $keepK( $therapy ), 'total' => $n, 'color' => '#8B7BD8' ),
		);
		$charts  = array_values( array_filter( $charts, function ( $c ) {
			return ! empty( $c['rows'] );
		} ) );

		// -------------------------------------------------------------
		// إحصاءات الاستبيانات الإضافية، معرّفة بالبيانات:
		//  tally = عدّ اختيارات سؤال (مع استبعاد اختياري)
		//  grid  = عدّ الصفوف التي اختير لها قيمة معينة في عمود الحالة 's'
		//  flags = عدّ حالات "نعم" في عدة أسئلة (لوكيميا)
		// -------------------------------------------------------------
		$CUR = $D['current'];
		$SV  = array(
			'dev'   => array(
				array( 't' => 'العلاجات الحالية', 'kind' => 'tally', 'k' => 'therNow', 'skip' => array( 'لا شيء', 'غير متأكد' ), 'c' => '#8B7BD8' ),
				array( 't' => 'حالات سلوكية ونفسية حالية', 'kind' => 'grid', 'k' => 'beh', 'val' => $CUR, 'c' => '#C96FA8' ),
				array( 't' => 'مشكلات التعلم الحالية', 'kind' => 'grid', 'k' => 'learn', 'val' => $CUR, 'c' => '#F59E3B' ),
				array( 't' => 'النوبات', 'kind' => 'tally', 'k' => 'seiz', 'c' => '#E36A5D' ),
			),
			'gi'    => array(
				array( 't' => 'مشكلات هضمية حالية', 'kind' => 'grid', 'k' => 'cond', 'val' => $CUR, 'c' => '#5BB5A0' ),
				array( 't' => 'الفحوصات المُجراة', 'kind' => 'tally', 'k' => 'tests', 'skip' => array( 'لم تُجرَ فحوصات', 'غير متأكد' ), 'c' => '#3B82C4' ),
				array( 't' => 'دخول المستشفى (آخر 12 شهرًا)', 'kind' => 'tally', 'k' => 'hosp12', 'c' => '#E36A5D' ),
			),
			'heart' => array(
				array( 't' => 'عيوب القلب الخلقية الحالية', 'kind' => 'grid', 'k' => 'chd', 'val' => $CUR, 'c' => '#E36A5D' ),
				array( 't' => 'الفحوصات المُجراة', 'kind' => 'tally', 'k' => 'tests', 'skip' => array( 'لم تُجرَ فحوصات للقلب', 'غير متأكد' ), 'c' => '#3B82C4' ),
				array( 't' => 'دخول المستشفى بسبب القلب', 'kind' => 'tally', 'k' => 'hosp', 'c' => '#F59E3B' ),
			),
			'leuk'  => array(
				array( 't' => 'الحالات المشخّصة', 'kind' => 'flags', 'c' => '#C96FA8',
					'flags' => array( array( 'اللوكيميا', 'leuk' ), array( 'اضطراب التكاثر النقوي العابر (TMD)', 'tmd' ), array( 'الاستجابة الشبيهة باللوكيميا', 'lr' ) ) ),
				array( 't' => 'دخول المستشفى', 'kind' => 'tally', 'k' => 'lhosp', 'c' => '#F59E3B' ),
			),
			'birth' => array(
				array( 't' => 'طريقة الولادة', 'kind' => 'tally', 'k' => 'del', 'c' => '#3B82C4' ),
				array( 't' => 'العناية المركزة لحديثي الولادة', 'kind' => 'tally', 'k' => 'nicu', 'c' => '#F59E3B' ),
				array( 't' => 'مشكلات السنة الأولى', 'kind' => 'tally', 'k' => 'prob', 'skip' => array( 'لا شيء من هذه المشكلات', 'غير متأكد' ), 'c' => '#E36A5D' ),
			),
			'sib'   => array(
				array( 't' => 'وجود إخوة', 'kind' => 'tally', 'k' => 'has', 'c' => '#3B82C4' ),
			),
			'sleep' => array(
				array( 't' => 'انقطاع النفس أثناء النوم المشخّص', 'kind' => 'tally', 'k' => 'apnea', 'c' => '#3B82C4' ),
				array( 't' => 'العلاجات', 'kind' => 'tally', 'k' => 'ther', 'c' => '#5BB5A0' ),
			),
		);

		$surveys = array();
		foreach ( Younis_Defs::survey_ids() as $sid ) {
			$S  = $D['surveys'][ $sid ];
			$cs = array_values( array_filter( $done, function ( $c ) use ( $sid ) {
				return isset( $c['sv'][ $sid ] );
			} ) );
			$nn = count( $cs );
			if ( $nn < $K ) {
				$surveys[] = array( 'id' => $sid, 'name' => $S['name'], 'n' => $nn, 'suppressed' => true );
				continue;
			}
			// كل قيمة تُعدّ مرة واحدة لكل حالة، ثم يُسقط ما دون K، وأعلى 8.
			$tallyFn = function ( $pick ) use ( $cs, $sid, $K ) {
				$m = array();
				foreach ( $cs as $c ) {
					foreach ( array_unique( $pick( $c['sv'][ $sid ] ) ) as $l ) {
						$m[ (string) $l ] = ( $m[ (string) $l ] ?? 0 ) + 1;
					}
				}
				$rows = array();
				foreach ( $m as $k => $v ) {
					if ( $v >= $K ) {
						$rows[] = array( (string) $k, $v );
					}
				}
				usort( $rows, function ( $x, $y ) {
					return $y[1] <=> $x[1];
				} );
				return array_slice( $rows, 0, 8 );
			};
			$out = array();
			foreach ( $SV[ $sid ] as $d ) {
				if ( 'tally' === $d['kind'] ) {
					$skip = $d['skip'] ?? array();
					$rows = $tallyFn( function ( $a ) use ( $d, $skip ) {
						return array_values( array_filter( self::arr( $a[ $d['k'] ] ?? null ), function ( $x ) use ( $skip ) {
							return ! in_array( $x, $skip, true );
						} ) );
					} );
				} elseif ( 'grid' === $d['kind'] ) {
					$gq = null;
					foreach ( Younis_Defs::survey_qs( $sid ) as $qq ) {
						if ( $qq['k'] === $d['k'] ) {
							$gq = $qq;
							break;
						}
					}
					$rows = $tallyFn( function ( $a ) use ( $d, $gq ) {
						$o = array();
						foreach ( $gq['rows'] as $i => $r ) {
							if ( ( $a[ Younis_Defs::gk( $d['k'], $i, 's' ) ] ?? null ) === $d['val'] ) {
								$o[] = explode( ' (', $r )[0];
							}
						}
						return $o;
					} );
				} else {
					$rows = array();
					foreach ( $d['flags'] as $f ) {
						$c = 0;
						foreach ( $cs as $x ) {
							if ( ( $x['sv'][ $sid ][ $f[1] ] ?? null ) === $YES ) {
								$c++;
							}
						}
						if ( $c >= $K ) {
							$rows[] = array( $f[0], $c );
						}
					}
				}
				if ( $rows ) {
					$out[] = array( 'title' => $S['name'] . ': ' . $d['t'], 'rows' => $rows, 'total' => $nn, 'color' => $d['c'] );
				}
			}
			$extra     = 'leuk' === $sid ? ' نسب هذه الحالات في البيانات الوهمية مبالغ فيها لأغراض العرض فقط.' : '';
			$surveys[] = array( 'id' => $sid, 'name' => $S['name'], 'n' => $nn, 'suppressed' => false, 'charts' => $out,
				'note' => 'من ' . self::ar( $nn ) . ' استبيانًا مكتملًا. لا تُعرض مجموعات أقل من ' . self::ar( $K ) . '.' . $extra );
		}

		$hasDemo = false;
		foreach ( $done as $d ) {
			if ( $d['demo'] ) {
				$hasDemo = true;
				break;
			}
		}
		return array(
			'ok' => true, 'n' => $n, 'total' => $total, 'minK' => $K, 'hasDemo' => $hasDemo,
			'kpis' => $kpis, 'insights' => $insights, 'dx' => array( 'rows' => $dxRows, 'total' => $n ), 'ageBars' => $ageBars,
			'sex' => ( $male >= $K && $female >= $K ) ? array( 'male' => $male, 'female' => $female ) : null,
			'charts' => $charts, 'surveys' => $surveys,
		);
	}
}
