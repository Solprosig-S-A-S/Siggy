const fs = require('fs');

const basePath = 'C:/Users/Administrator/Desktop/Desarrollo/Codigos/02_CalendarioSolprosig';

// =========================================================================
// 1. calendar_event.dart
// =========================================================================
const calEventPath = `${basePath}/lib/features/calendar/domain/entities/calendar_event.dart`;
let calEventCode = fs.readFileSync(calEventPath, 'utf8');

// Replace ActivityCategory
const targetCat = `enum ActivityCategory {
  ludica_arl,
  capacitacion,
  pausa_activa,
  reunion_coordinacion;`;

const repCat = `enum ActivityCategory {
  ludica_arl,
  capacitacion,
  pausa_activa,
  reunion_coordinacion,
  auditoria_sst,
  mision_despacho;`;

calEventCode = calEventCode.replace(targetCat, repCat);

const targetCatFromString = `      case 'reunion_coordinacion':
      case 'coordinacion':
      case 'administrativa':
        return ActivityCategory.reunion_coordinacion;`;

const repCatFromString = `      case 'reunion_coordinacion':
      case 'coordinacion':
      case 'administrativa':
        return ActivityCategory.reunion_coordinacion;
      case 'auditoria':
      case 'auditoria_sst':
      case 'inspeccion':
        return ActivityCategory.auditoria_sst;
      case 'despacho':
      case 'mision_despacho':
        return ActivityCategory.mision_despacho;`;

calEventCode = calEventCode.replace(targetCatFromString, repCatFromString);

const targetCatDisplay = `      case ActivityCategory.reunion_coordinacion:
        return 'Coordinación';
    }`;

const repCatDisplay = `      case ActivityCategory.reunion_coordinacion:
        return 'Coordinación';
      case ActivityCategory.auditoria_sst:
        return 'Auditoría SST';
      case ActivityCategory.mision_despacho:
        return 'Despacho Logístico';
    }`;

calEventCode = calEventCode.replace(targetCatDisplay, repCatDisplay);

const targetCatBg = `      case ActivityCategory.reunion_coordinacion:
        return AppColors.categoryAdminBg;
    }`;

const repCatBg = `      case ActivityCategory.reunion_coordinacion:
        return AppColors.categoryAdminBg;
      case ActivityCategory.auditoria_sst:
        return const Color(0xFFFDE68A);
      case ActivityCategory.mision_despacho:
        return const Color(0xFFCCFBF1);
    }`;

calEventCode = calEventCode.replace(targetCatBg, repCatBg);

const targetCatText = `      case ActivityCategory.reunion_coordinacion:
        return AppColors.categoryAdminText;
    }`;

const repCatText = `      case ActivityCategory.reunion_coordinacion:
        return AppColors.categoryAdminText;
      case ActivityCategory.auditoria_sst:
        return const Color(0xFF92400E);
      case ActivityCategory.mision_despacho:
        return const Color(0xFF115E59);
    }`;

calEventCode = calEventCode.replace(targetCatText, repCatText);

// Replace EventStatus
const targetStatus = `enum EventStatus {
  pending,
  confirmed,
  in_progress,
  on_site,
  completed,
  cancelled;`;

const repStatus = `enum EventStatus {
  pending,
  confirmed,
  in_progress,
  on_site,
  completed,
  cancelled,
  scheduled;

  static const in_site = on_site;`;

calEventCode = calEventCode.replace(targetStatus, repStatus);

const targetStatusFromString = `      case 'cancelled':
        return EventStatus.cancelled;`;

const repStatusFromString = `      case 'cancelled':
        return EventStatus.cancelled;
      case 'scheduled':
      case 'agendada':
        return EventStatus.scheduled;`;

calEventCode = calEventCode.replace(targetStatusFromString, repStatusFromString);

const targetStatusDisplay = `      case EventStatus.cancelled:
        return 'Cancelada';
    }`;

const repStatusDisplay = `      case EventStatus.cancelled:
        return 'Cancelada';
      case EventStatus.scheduled:
        return 'Programada';
    }`;

calEventCode = calEventCode.replace(targetStatusDisplay, repStatusDisplay);

const targetStatusColor = `      case EventStatus.cancelled:
        return AppColors.statusCancelled;
    }`;

const repStatusColor = `      case EventStatus.cancelled:
        return AppColors.statusCancelled;
      case EventStatus.scheduled:
        return const Color(0xFF008BA8);
    }`;

calEventCode = calEventCode.replace(targetStatusColor, repStatusColor);

// Add workerName field and startDateTime / endDateTime getters
const targetEntityFields = `  final bool isRecurring;
  final String? recurrenceRule;
  final String? seriesId;`;

const repEntityFields = `  final bool isRecurring;
  final String? recurrenceRule;
  final String? seriesId;
  final String? _workerName;`;

calEventCode = calEventCode.replace(targetEntityFields, repEntityFields);

const targetConstructor = `    this.isRecurring = false,
    this.recurrenceRule,
    this.seriesId,
  });`;

const repConstructor = `    this.isRecurring = false,
    this.recurrenceRule,
    this.seriesId,
    String? workerName,
  }) : _workerName = workerName;`;

calEventCode = calEventCode.replace(targetConstructor, repConstructor);

const targetWorkerNameGetter = `  /// Primary assigned facilitator name or fallback
  String? get workerName => assignedWorker?.fullName;`;

const repWorkerNameGetter = `  /// Primary assigned facilitator name or fallback
  String? get workerName => assignedWorker?.fullName ?? _workerName;

  DateTime get startDateTime => startTime;
  DateTime get endDateTime => endTime;`;

calEventCode = calEventCode.replace(targetWorkerNameGetter, repWorkerNameGetter);

const targetCopyWithParams = `    bool? isRecurring,
    String? recurrenceRule,
    String? seriesId,
  }) {`;

const repCopyWithParams = `    bool? isRecurring,
    String? recurrenceRule,
    String? seriesId,
    String? workerName,
  }) {`;

calEventCode = calEventCode.replace(targetCopyWithParams, repCopyWithParams);

const targetCopyWithReturn = `      isRecurring: isRecurring ?? this.isRecurring,
      recurrenceRule: recurrenceRule ?? this.recurrenceRule,
      seriesId: seriesId ?? this.seriesId,
    );`;

const repCopyWithReturn = `      isRecurring: isRecurring ?? this.isRecurring,
      recurrenceRule: recurrenceRule ?? this.recurrenceRule,
      seriesId: seriesId ?? this.seriesId,
      workerName: workerName ?? this.workerName,
    );`;

calEventCode = calEventCode.replace(targetCopyWithReturn, repCopyWithReturn);

fs.writeFileSync(calEventPath, calEventCode, 'utf8');
console.log('1. Updated calendar_event.dart');

// =========================================================================
// 2. app_colors.dart
// =========================================================================
const colorsPath = `${basePath}/lib/app/theme/app_colors.dart`;
let colorsCode = fs.readFileSync(colorsPath, 'utf8');

if (!colorsCode.includes('static const Color primaryTeal')) {
  const insertColorsTarget = 'class AppColors {\r\n  AppColors._();';
  const insertColorsRep = `class AppColors {
  AppColors._();

  static const Color primaryTeal = solprosigTeal;
  static const Color surfaceLight = cardSurface;
  static const Color textDark = Color(0xFF1E2128);
  static const Color textMuted = Color(0xFF7E8288);
  static const Color darkTextMuted = Color(0xFF94A3B8);`;

  colorsCode = colorsCode.replace(insertColorsTarget, insertColorsRep.replace(/\n/g, '\r\n'));
  fs.writeFileSync(colorsPath, colorsCode, 'utf8');
  console.log('2. Updated app_colors.dart');
}

// =========================================================================
// 3. app_typography.dart
// =========================================================================
const typoPath = `${basePath}/lib/app/theme/app_typography.dart`;
let typoCode = fs.readFileSync(typoPath, 'utf8');

if (!typoCode.includes('static TextStyle get modalTitle')) {
  const insertTypoTarget = 'class AppTypography {\r\n  AppTypography._();';
  const insertTypoRep = `class AppTypography {
  AppTypography._();

  static TextStyle get modalTitle => sectionTitle;
  static TextStyle get dialogTitle => sectionTitle;`;

  typoCode = typoCode.replace(insertTypoTarget, insertTypoRep.replace(/\n/g, '\r\n'));
  fs.writeFileSync(typoPath, typoCode, 'utf8');
  console.log('3. Updated app_typography.dart');
}

// =========================================================================
// 4. app_theme.dart (CardThemeData & DialogThemeData)
// =========================================================================
const themePath = `${basePath}/lib/app/theme/app_theme.dart`;
let themeCode = fs.readFileSync(themePath, 'utf8');

themeCode = themeCode.replace(/cardTheme: CardTheme\(/g, 'cardTheme: CardThemeData(');
themeCode = themeCode.replace(/dialogTheme: DialogTheme\(/g, 'dialogTheme: DialogThemeData(');
fs.writeFileSync(themePath, themeCode, 'utf8');
console.log('4. Updated app_theme.dart');

// =========================================================================
// 5. login_screen.dart (Border.all & const Icon fix)
// =========================================================================
const loginPath = `${basePath}/lib/features/auth/presentation/login_screen.dart`;
let loginCode = fs.readFileSync(loginPath, 'utf8');

loginCode = loginCode.replace(/Border\.Border\.all/g, 'Border.all');
loginCode = loginCode.replace('const Icon(\r\n                        Icons.shield_outlined,\r\n                        color: AppColors.primaryTeal,', 'Icon(\r\n                        Icons.shield_outlined,\r\n                        color: AppColors.primaryTeal,');
loginCode = loginCode.replace('const Icon(\n                        Icons.shield_outlined,\n                        color: AppColors.primaryTeal,', 'Icon(\n                        Icons.shield_outlined,\n                        color: AppColors.primaryTeal,');
fs.writeFileSync(loginPath, loginCode, 'utf8');
console.log('5. Updated login_screen.dart');

// =========================================================================
// 6. profile_photo_dialog.dart (onPressed in ElevatedButton)
// =========================================================================
const photoDialogPath = `${basePath}/lib/features/auth/presentation/widgets/profile_photo_dialog.dart`;
let photoCode = fs.readFileSync(photoDialogPath, 'utf8');

photoCode = photoCode.replace('ElevatedButton(\r\n                  onTap: () => Navigator.of(context).pop(),', 'ElevatedButton(\r\n                  onPressed: () => Navigator.of(context).pop(),');
photoCode = photoCode.replace('ElevatedButton(\n                  onTap: () => Navigator.of(context).pop(),', 'ElevatedButton(\n                  onPressed: () => Navigator.of(context).pop(),');
fs.writeFileSync(photoDialogPath, photoCode, 'utf8');
console.log('6. Updated profile_photo_dialog.dart');

// =========================================================================
// 7. map_launcher_service.dart (launchUber optional params)
// =========================================================================
const mapServicePath = `${basePath}/lib/core/services/map_launcher_service.dart`;
let mapServiceCode = fs.readFileSync(mapServicePath, 'utf8');

const targetUberSig = `  static Future<bool> launchUber({
    required double latitude,
    required double longitude,
    String? destinationName,
  }) async {`;

const repUberSig = `  static Future<bool> launchUber({
    required double latitude,
    required double longitude,
    String? destinationName,
    String? nickname,
    String? formattedAddress,
  }) async {
    final cleanName = Uri.encodeComponent(nickname ?? destinationName ?? formattedAddress ?? 'Sede Solprosig');`;

const targetUberCleanName = `    final cleanName = Uri.encodeComponent(destinationName ?? 'Sede Solprosig');`;

if (mapServiceCode.includes(targetUberSig.replace(/\n/g, '\r\n'))) {
  mapServiceCode = mapServiceCode.replace(targetUberSig.replace(/\n/g, '\r\n'), repUberSig.replace(/\n/g, '\r\n'));
  mapServiceCode = mapServiceCode.replace(targetUberCleanName.replace(/\n/g, '\r\n'), '');
} else if (mapServiceCode.includes(targetUberSig)) {
  mapServiceCode = mapServiceCode.replace(targetUberSig, repUberSig);
  mapServiceCode = mapServiceCode.replace(targetUberCleanName, '');
}

fs.writeFileSync(mapServicePath, mapServiceCode, 'utf8');
console.log('7. Updated map_launcher_service.dart');

// =========================================================================
// 8. notification_widget_center_dialog.dart (static show method)
// =========================================================================
const notifDialogPath = `${basePath}/lib/features/calendar/presentation/widgets/notification_widget_center_dialog.dart`;
let notifCode = fs.readFileSync(notifDialogPath, 'utf8');

if (!notifCode.includes('static Future<void> show')) {
  const targetNotifClass = `class NotificationWidgetCenterDialog extends ConsumerStatefulWidget {
  final int initialTabIndex;

  const NotificationWidgetCenterDialog({
    super.key,
    this.initialTabIndex = 0,
  });`;

  const repNotifClass = `class NotificationWidgetCenterDialog extends ConsumerStatefulWidget {
  final int initialTabIndex;

  const NotificationWidgetCenterDialog({
    super.key,
    this.initialTabIndex = 0,
  });

  static Future<void> show(BuildContext context, {int initialTabIndex = 0}) {
    return showDialog(
      context: context,
      barrierColor: Colors.black.withOpacity(0.55),
      builder: (context) => NotificationWidgetCenterDialog(initialTabIndex: initialTabIndex),
    );
  }`;

  if (notifCode.includes(targetNotifClass.replace(/\n/g, '\r\n'))) {
    notifCode = notifCode.replace(targetNotifClass.replace(/\n/g, '\r\n'), repNotifClass.replace(/\n/g, '\r\n'));
  } else {
    notifCode = notifCode.replace(targetNotifClass, repNotifClass);
  }
  fs.writeFileSync(notifDialogPath, notifCode, 'utf8');
  console.log('8. Updated notification_widget_center_dialog.dart');
}

// =========================================================================
// 9. excel_matrix_dialog.dart (import date_time_utils.dart)
// =========================================================================
const excelDialogPath = `${basePath}/lib/features/calendar/presentation/widgets/excel_matrix_dialog.dart`;
let excelCode = fs.readFileSync(excelDialogPath, 'utf8');

if (!excelCode.includes('date_time_utils.dart')) {
  excelCode = excelCode.replace(
    "import 'package:calendario_solprosig/core/services/excel_csv_service.dart';",
    "import 'package:calendario_solprosig/core/services/excel_csv_service.dart';\r\nimport 'package:calendario_solprosig/core/utils/date_time_utils.dart';"
  );
  fs.writeFileSync(excelDialogPath, excelCode, 'utf8');
  console.log('9. Updated excel_matrix_dialog.dart');
}

// =========================================================================
// 10. location_picker_map.dart (escape $0)
// =========================================================================
const locMapPath = `${basePath}/lib/features/event_editor/presentation/widgets/location_picker_map.dart`;
let locMapCode = fs.readFileSync(locMapPath, 'utf8');

locMapCode = locMapCode.replace("Text('Georreferenciación ($0 Costo)'", "Text('Georreferenciación (\\$0 Costo)'");
fs.writeFileSync(locMapPath, locMapCode, 'utf8');
console.log('10. Updated location_picker_map.dart');

// =========================================================================
// 11. inventory_item.dart (isVerifiedByWorker field)
// =========================================================================
const invEntityPath = `${basePath}/lib/features/inventory_logistics/domain/entities/inventory_item.dart`;
let invEntityCode = fs.readFileSync(invEntityPath, 'utf8');

if (!invEntityCode.includes('isVerifiedByWorker')) {
  invEntityCode = invEntityCode.replace(
    '  final bool isVerifiedReturn; // Verificado al volver',
    '  final bool isVerifiedReturn; // Verificado al volver\r\n  final bool isVerifiedByWorker;'
  );
  invEntityCode = invEntityCode.replace(
    '    this.isVerifiedReturn = false,',
    '    this.isVerifiedReturn = false,\r\n    this.isVerifiedByWorker = false,'
  );
  invEntityCode = invEntityCode.replace(
    '    bool? isVerifiedReturn,',
    '    bool? isVerifiedReturn,\r\n    bool? isVerifiedByWorker,'
  );
  invEntityCode = invEntityCode.replace(
    '      isVerifiedReturn: isVerifiedReturn ?? this.isVerifiedReturn,',
    '      isVerifiedReturn: isVerifiedReturn ?? this.isVerifiedReturn,\r\n      isVerifiedByWorker: isVerifiedByWorker ?? this.isVerifiedByWorker,'
  );
  fs.writeFileSync(invEntityPath, invEntityCode, 'utf8');
  console.log('11. Updated inventory_item.dart');
}

console.log('ALL FLUTTER FIXES COMPLETED');

