// Forecast and current-observation fields from the two Dec 30, 2026 Board
// weather.json publications. Keep the issuance and receipt times separate.

// 810deeca0c216c491af3a0c8b5343cb297f5f84e
export const golf = {
  "metar": "METAR KMEM 301054Z 07004KT 10SM SCT250 02/M01 A3025 RMK AO2 SLP243 T00221006 $",
  "metarObservedZ": "2026-12-30T10:54:00Z",
  "metarFetchStatus": "OK",
  "atisText": "MEM ATIS INFO G 1054Z. 07004KT 10SM SCT250 02/M01 A3025 (THREE ZERO TWO FIVE) RMK AO2 SLP243 T00221006. VISUAL APCH IN USE RY 18C. DEPG RWYS 18L, 18C, 18R. NOTICE TO AIRMEN. RY 36C ALS OTS, RY 27 PAPI OTS. RWY 18R ALIGNMENT INDICATOR LIGHTS OTS. BIRD ACTIVITY RPTD IN THE VC OF THE ARPT. READBACK ALL RWY HOLD SHORT INSTRUCTIONS. CONSOLIDATED WAKE TURBULENCE . STANDARDS IN EFFECT. 222' CRANE IS DOWN. AT GATES 18, 20, 22, 23, 40 CTC GC FOR PUSHBACK. ...ADVS YOU HAVE INFO G",
  "atisObservedZ": "2026-12-30T10:54:00Z",
  "atisReportedLetter": "G",
  "atisReportIdentity": "G:1054Z",
  "atisFetchStatus": "OK",
  "atisSourceIsCurrent": true,
  "atisAgeMinutes": 2,
  "atisSelectedSource": "ATIS_INFO_API+ATIS_RELAY",
  "atisReportedArrRunways": "18C",
  "atisReportedDepRunways": "18L / 18C / 18R",
  "atisReportedClosedRunways": "NONE",
  "allFeedsUpdatedZ": "2026-12-30 10:55Z",
  "taf": "TAF KMEM 300901Z 3009/3112 VRB03KT P6SM FEW030 BKN250 \n  TEMPO 3010/3014 5SM BR FEW002 BKN200 \n  FM301400 10005KT P6SM BKN200 \n  FM310000 13004KT P6SM FEW250",
  "tafFetchStatus": "OK",
  "obsSource": "ATIS",
  "obsFieldSources": {
    "wind": "ATIS",
    "tempDp": "ATIS",
    "altimeter": "ATIS",
    "visibility": "ATIS",
    "ceiling": "NONE"
  },
  "windDisplay": "07004KT",
  "windDirDeg": 70,
  "windSpeedKt": 4,
  "windGustKt": null,
  "tempC": 2,
  "dewpointC": -1,
  "tempDpDisplay": "02/M01",
  "altimeterRaw": 30.25,
  "altimeter": "30.25",
  "visibilitySm": 10.0,
  "visibilityDisplay": "10 SM",
  "ceilingFt": null,
  "ceilingDisplay": "UNL",
  "wxAlerts": [
    {
      "code": "BR",
      "label": "MIST",
      "emoji": "🌫️",
      "category": "mist",
      "sources": [
        "TAF"
      ],
      "severity": "forecast_info",
      "displayTone": "blue",
      "flash": false,
      "pulse": false,
      "priority": 70,
      "text": "BR PSBL NOW-14Z",
      "displayText": "🌫️ BR PSBL NOW-14Z",
      "tafWindow": "NOW-14Z",
      "tafStartKey": 730,
      "tafGroupType": "TEMPO",
      "tafStartIso": "2026-12-30T10:00:00Z",
      "tafEndIso": "2026-12-30T14:00:00Z"
    }
  ],
  "wxAlertVisible": true,
  "wxAlertText": "🌫️ BR PSBL NOW-14Z",
  "workflowMetadata": {
    "lastWorkflowTimestampZ": "2026-12-30 10:55:47Z"
  }
};

// 54f2f406a42301033920fad27cb5808e754a7c22
export const hotel = {
  "metar": "METAR KMEM 301054Z 07004KT 10SM SCT250 02/M01 A3025 RMK AO2 SLP243 T00221006 $",
  "metarObservedZ": "2026-12-30T10:54:00Z",
  "metarFetchStatus": "OK",
  "atisText": "MEM ATIS INFO H 1054Z. 07004KT 10SM SCT250 02/M01 A3025 (THREE ZERO TWO FIVE). SIMUL VISUAL APCHS IN USE RY 18L, 18R. DEPG RWYS 18L, 18C, 18R. NOTICE TO AIRMEN. RY 36C ALS OTS, RY 27 PAPI OTS. RWY 18R ALIGNMENT INDICATOR LIGHTS OTS. BIRD ACTIVITY RPTD IN THE VC OF THE ARPT. READBACK ALL RWY HOLD SHORT INSTRUCTIONS. CONSOLIDATED WAKE TURBULENCE . STANDARDS IN EFFECT. 222' CRANE IS DOWN. AT GATES 18, 20, 22, 23, 40 CTC GC FOR PUSHBACK. ...ADVS YOU HAVE INFO H",
  "atisObservedZ": "2026-12-30T10:54:00Z",
  "atisReportedLetter": "H",
  "atisReportIdentity": "H:1054Z",
  "atisFetchStatus": "OK",
  "atisSourceIsCurrent": true,
  "atisAgeMinutes": 52,
  "atisSelectedSource": "ATIS_INFO_API+ATIS_RELAY",
  "atisReportedArrRunways": "18L / 18R",
  "atisReportedDepRunways": "18L / 18C / 18R",
  "atisReportedClosedRunways": "NONE",
  "allFeedsUpdatedZ": "2026-12-30 11:45Z",
  "taf": "TAF KMEM 301120Z 3012/3118 07004KT P6SM BKN250 \n  FM310000 14003KT P6SM FEW250 \n  FM311600 16007KT P6SM SKC",
  "tafFetchStatus": "OK",
  "obsSource": "ATIS",
  "obsFieldSources": {
    "wind": "ATIS",
    "tempDp": "ATIS",
    "altimeter": "ATIS",
    "visibility": "ATIS",
    "ceiling": "NONE"
  },
  "windDisplay": "07004KT",
  "windDirDeg": 70,
  "windSpeedKt": 4,
  "windGustKt": null,
  "tempC": 2,
  "dewpointC": -1,
  "tempDpDisplay": "02/M01",
  "altimeterRaw": 30.25,
  "altimeter": "30.25",
  "visibilitySm": 10.0,
  "visibilityDisplay": "10 SM",
  "ceilingFt": null,
  "ceilingDisplay": "UNL",
  "wxAlerts": [],
  "wxAlertVisible": false,
  "wxAlertText": "NONE",
  "workflowMetadata": {
    "lastWorkflowTimestampZ": "2026-12-30 11:45:47Z"
  }
};
