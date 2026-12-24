// js/01-config.js
const SHEET_ID = "1ronrqy8qKeUfgGMOSLQ67Fq2NblIpC_CATmX5DbW1gU";
const EXPORT_BASE = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv`;
const SHEET_URLS = {
  itemDetailsCsv: `${EXPORT_BASE}&gid=1130212999`,
  baselineCsv: `${EXPORT_BASE}&gid=1485508963`,
  cssdBackupCsv: `${EXPORT_BASE}&gid=1012357863`,
  holidayCsv: `${EXPORT_BASE}&gid=1038460608`
};

const FORMS_CONFIG = {
  "Takeout": {
    "formUrl": "https://docs.google.com/forms/d/e/1FAIpQLSddLygr0cSXMcI_COTbZECcSDkcUsCID19Acw3kd8jJOA5XQQ/formResponse",
    "entries": {
      "record_date": "entry.1180154497",
      "record_time": "entry.1389004027",
      "staff_id": "entry.648008245",
      "department": "entry.629744662",
      "item_code": "entry.1385331244",
      "quantity": "entry.1951874426",
      "bed_no": "entry.485616499"
    }
  },
  "Return": {
    "formUrl": "https://docs.google.com/forms/d/e/1FAIpQLSewIeFHH8bZV7hpGpdntfa_GkXpo1w9sd17CNSD-HoLEPsbTw/formResponse",
    "entries": {
      "record_date": "entry.1287992965",
      "record_time": "entry.2077230975",
      "staff_id": "entry.590450819",
      "department": "entry.1998936437",
      "item_code": "entry.401294717",
      "quantity": "entry.332661342",
      "bed_no": "entry.1345518438"
    }
  },
  "Request": {
    "formUrl": "https://docs.google.com/forms/d/e/1FAIpQLSckh3h2NdSB3sSYCAO0fv_lYoSZrJC9QHevIDyY_LuIzRwO4Q/formResponse",
    "entries": {
      "record_date": "entry.1094871495",
      "record_time": "entry.388107948",
      "staff_id": "entry.1060486182",
      "department": "entry.2049232845",
      "item_code": "entry.224330694",
      "quantity": "entry.1188065581"
    }
  },
  "Bedside": {
    "formUrl": "https://docs.google.com/forms/d/e/1FAIpQLSeJtZPAqQMMVuSVXW1khoERgsYkpcjhwhYPCpfq0fyVCaASGA/formResponse",
    "entries": {
      "record_date": "entry.1923775660",
      "record_time": "entry.67460373",
      "staff_id": "entry.1542002903",
      "department": "entry.118015507",
      "item_code": "entry.1173730560",
      "quantity": "entry.1196995395",
      "bed_no": "entry.1941827433"
    }
  },
  "Shiftcheck": {
    "formUrl": "https://docs.google.com/forms/d/e/1FAIpQLSdWNHv5Yknw6Ow8TOYFjSZK8oJPuvfXopmu2N0GnCoko9klBg/formResponse",
    "entries": {
      "record_date": "entry.2122422755",
      "record_time": "entry.431982958",
      "staff_id": "entry.219848044",
      "department": "entry.1583483843",
      "item_code": "entry.252419121",
      "quantity": "entry.958965508",
      "redbox_qty": "entry.124984360",
      "bedside_qty": "entry.567942040",
      "photo_ref": "entry.1790888380",
      "remark": "entry.875537758"
    }
  },
  "Reclaim": {
    "formUrl": "https://docs.google.com/forms/d/e/1FAIpQLSdEtK934CiU75t22kPlcpTZfdeBlMtYThPa3BKw3Vmb2JM00w/formResponse",
    "entries": {
      "record_date": "entry.121558772",
      "record_time": "entry.782320818",
      "staff_id": "entry.812052626",
      "department": "entry.862239472",
      "item_code": "entry.50998473",
      "quantity": "entry.484876920",
      "redbox_qty": "entry.1026619048",
      "bedside_qty": "entry.1945174130",
      "unplaced_find_qty": "entry.533692588",
      "unplaced_bedside_qty": "entry.715430347",
      "photo_ref": "entry.1936141199",
      "remark": "entry.1368179715"
    }
  },
  "Cancel Reclaim": {
    "formUrl": "https://docs.google.com/forms/d/e/1FAIpQLSdqHBYTd6MKLooc_ibbCFqYMIUqGJmrD7mzqS6-BJ5HI6cSeQ/formResponse",
    "entries": {
      "record_date": "entry.404698854",
      "record_time": "entry.114834272",
      "staff_id": "entry.1407809032",
      "department": "entry.848726008",
      "item_code": "entry.1944891160",
      "quantity": "entry.655970544",
      "remark": "entry.1641229434"
    }
  },
  "Admin_Ward_Supply": {
    "formUrl": "https://docs.google.com/forms/d/e/1FAIpQLSeo84O6oBnsMYljDn8_uNkniHNCM_9Q4bO14Tzm09dQqp77FA/formResponse",
    "entries": {
      "record_date": "entry.1905638581",
      "source_date": "entry.1484797149",
      "ward": "entry.1335348609",
      "item_code": "entry.512484268",
      "item_name": "entry.979422631",
      "item_type": "entry.1486409579",
      "baseline": "entry.1691517484",
      "shelf_qty": "entry.2029285085",
      "bedside_qty": "entry.889639648",
      "redbox_qty": "entry.1026704989",
      "yesterday_req_qty": "entry.2066931865",
      "carry_over_qty": "entry.1459765249",
      "need_qty": "entry.626965551",
      "fulfilled_qty": "entry.799133061",
      "next_carry_over_qty": "entry.1112462299",
      "staff_id": "entry.715427619"
    }
  },
  "Admin_TKOH_Check": {
    "formUrl": "https://docs.google.com/forms/d/e/1FAIpQLSf2Znjcz6AMHPITV7qOEsJc1cmzuStLq3IoU_DTvTvAQE3aXA/formResponse",
    "entries": {
      "check_date": "entry.1343769533",
      "next_check_date": "entry.509096593",
      "dispatch_date": "entry.1228113305",
      "item_code": "entry.994303725",
      "item_name": "entry.1312273626",
      "is_local_hhh": "entry.1192737090",
      "tkoh_request_qty": "entry.1154744203",
      "carry_in_shortage_qty": "entry.238642777",
      "expected_return_qty": "entry.1694063443",
      "tkoh_returned_qty": "entry.1642914153",
      "diff_qty": "entry.1676589346",
      "shortage_qty": "entry.1714890425",
      "next_day_add_qty": "entry.1011494814",
      "status": "entry.1976631284",
      "staff_id": "entry.1150863974"
    }
  }
};

const RESPONSE_SHEET_GIDS = {
  "Takeout": "1374649182",
  "Return": "300620349",
  "Request": "1967488622",
  "Bedside": "2108566811",
  "Shiftcheck": "1128941864",
  "Reclaim": "308512149",
  "Cancel Reclaim": "336782275",
  "Admin_Ward_Supply": "480474961",
  "Admin_TKOH_Check": "93879645"
};

const SPECIAL_TKOH_REQUEST_CODES = new Set(["D13", "U06"]);
const FALLBACK_DEPTS = ["Ward 3B", "Ward 1A", "Ward 2A", "Ward 4D", "Ward 7H"];

const DEFAULT_HOLIDAYS = [
  "2026-02-17", "2026-02-18", "2026-02-19", "2026-04-03", "2026-04-04",
  "2026-04-06", "2026-04-07", "2026-05-01", "2026-05-25", "2026-06-19",
  "2026-07-01", "2026-09-26", "2026-10-01", "2026-10-19", "2026-12-25",
  "2026-12-26", "2027-01-01", "2027-02-06", "2027-02-08", "2027-02-09",
  "2027-03-26", "2027-03-27", "2027-03-29", "2027-04-05", "2027-05-01",
  "2027-05-13", "2027-06-09", "2027-07-01", "2027-09-16", "2027-10-01",
  "2027-10-08", "2027-12-25", "2027-12-27",
  "2026-10-17", "2026-10-18", "2026-10-24", "2026-10-25", "2026-10-31",
  "2026-11-01", "2026-11-07", "2026-11-08", "2026-11-14", "2026-11-15",
  "2026-11-21", "2026-11-22", "2026-11-28", "2026-11-29", "2026-12-05",
  "2026-12-06", "2026-12-12", "2026-12-13", "2026-12-19", "2026-12-20",
  "2027-01-02", "2027-01-03", "2027-01-09", "2027-01-10", "2027-01-16", "2027-01-17"
];

const CACHE_KEYS = {
  itemDetails: "cssd_item_details_v17",
  baselineMatrix: "cssd_baseline_matrix_v17",
  cssdBackupMap: "cssd_backup_map_v17",
  holidays: "cssd_holidays_v17",
  wardDept: "cssd_current_dept_v17",
  empId: "cssd_emp_id_v17",
  records: "cssd_records_v17",
  photos: "cssd_redbox_photos_v17",
  lastSealMap: "cssd_last_seal_map_v17",
  reclaimWindowMap: "cssd_reclaim_window_map_v17",
  adminState: "cssd_admin_state_v17",
  activeWorkState: "cssd_active_work_state_v17"
};
