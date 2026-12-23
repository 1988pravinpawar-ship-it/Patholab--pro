# PathoLab Pro - रक्त तपासणी व बिलिंग सॉफ्टवेअर (System Manual)

## 📌 प्रोजेक्ट ओळख व माहिती (Project Identity)
* **नाव:** PathoLab Pro - रक्त तपासणी व बिलिंग सॉफ्टवेअर
* **ॲप आयडी (Applet ID):** `4f5fe39e-2447-4273-93ee-83e1242c0b2a`
* **वापरकर्ता:** श्री. प्रवीण पवार (`1988pravinpawar@gmail.com`)
* **उद्देश:** पॅथॉलॉजी लॅबोरेटरीसाठी संपूर्ण रक्त तपासणी निकाल नोंदणी, नॉर्मल संदर्भ श्रेणी, क्लिनिकल इंडिकेशन्स, १-क्लिक खर्च व सवलत कॅल्क्युलेशन, A4 रिपोर्ट व बिल प्रिंटिंग, आणि विंडोज डेस्कटॉप सपोर्ट.

---

## 🛠️ मुख्य घटक व फाइल्स (Architecture & Components)

1. `src/types/pathology.ts`
   * `TestParameter`: चाचणी तपशील (नाव, मराठी नाव, श्रेणी, एकक, नॉर्मल श्रेणी, इंडिकेशन्स).
   * `PatientInfo`: रुग्णाचा तपशील (आयडी, नाव, वय, लिंग, संपर्क, रेफरिंग डॉक्टर, सॅम्पल तारीख/प्रकार).
   * `TestResultValue`: रुग्णाचे मोजलेले निकाल, हाय/लो फ्लॅग, फी व शेरा.
   * `BillingDetails`: एकूण बिल, नाव दिलेला खर्च (Expense Name & %), सवलत (Discount %), देय रक्कम, लॅब नफा, जमा/बाकी, पेमेंट मोड व सूचना.
   * `LabSettings`: लॅब नाव, पत्ता, संपर्क, डॉक्टरांची पदवी, डीफॉल्ट खर्च नाव व टक्केवारी.

2. `src/data/defaultTests.ts`
   * CBC, Diabetes, Lipid Profile, Liver Function Test (LFT), Kidney Function Test (KFT), Thyroid, Serology, Dengue, Malaria, Vitamins B12/D3 इ. चाचण्यांचे प्रमाणबद्ध डेटाबेस.

3. `src/utils/calculator.ts`
   * `evaluateResultStatus()`: रिझल्ट टाईप करताच High/Low/Critical ऑटोमॅटिक शोधणे.
   * `computeBilling()`: १-क्लिकमध्ये खर्च टक्केवारी, डिस्काउंट व निव्वळ नफा कॅल्क्युलेट करणे.

4. `src/utils/storage.ts`
   * `exportFullBackup()`: संपूर्ण डेटाबेसचा `.json` बॅकअप डाउनलोड.
   * `exportPatientsToExcelCSV()`: सर्व रुग्णांची यादी Microsoft Excel मध्ये चालणाऱ्या `.csv` फाईलमध्ये डाउनलोड.
   * `importFullBackup()`: संगणकावरून जुना डेटा एका सेकंदात रिस्टोअर करणे.

5. `src/components/`
   * `PatientForm.tsx`: रुग्ण नोंदणी व १-क्लिक चाचणी पॅनेल्स.
   * `ResultEntryTable.tsx`: निकाल नोंदणी, जागेवरच नवीन टेस्ट टाईप करणे (`+ जागेवरच नवीन टेस्ट टाईप करा`), आणि इनलाइन नॉर्मल श्रेणी बदलणे.
   * `BillingCalculator.tsx`: १-क्लिक चार्जेस, खर्च व सवलत कॅल्क्युलेटर.
   * `PrintableReport.tsx`: A4 लॅब रिपोर्ट (२-३ टेस्ट कॉम्पॅक्ट फिट व प्री-प्रिंटेड लेटरहेड पर्यायांसह).
   * `PrintableInvoice.tsx`: अधिकृत बिल/पावती प्रिंटर.
   * `PatientHistory.tsx`: रुग्ण संग्रह, शोध व एक्सेल डाउनलोड.
   * `TestMasterManager.tsx`: कायमस्वरूपी टेस्ट मास्टर व नॉर्मल श्रेणी व्यवस्थापक.
   * `SettingsModal.tsx`: लॅब ब्रँडिंग व बॅकअप.
   * `UserGuideModal.tsx`: मराठी वापर मार्गदर्शक.
   * `WindowsInstallGuide.tsx`: विंडोज डेस्कटॉप PWA इन्स्टॉलेशन.

---

## 💡 भविष्यातील अपडेट्स कसे मागावेत? (Instructions for Future Updates)
भविष्यात जेव्हा कधी या सॉफ्टवेअरमध्ये बदल करायचे असतील, तेव्हा फक्त खालीलप्रमाणे साधा मेसेज पाठवावा:
* *"माझ्या PathoLab Pro ॲपमध्ये खालील नवीन बदल करून द्या: [तुमची आवश्यकता लिहा]"*
* सिस्टम आपोआप या मॅन्युअलचा संदर्भ घेऊन सर्व कोड जसाच्या तसा ओळखून तात्काळ अद्ययावत करेल.

---

## ⚙️ कायमस्वरूपी बिल्ड नियम (Standing Maintenance Rule: 7z Auto-Install / Repair)
* कंटेनर रीसेट झाल्यामुळे किंवा काही कारणाने `7z` / `7za` (`p7zip-full`) डिलीट किंवा करप्ट झाल्यास युझरला पुन्हा कमांड मागण्याची गरज नाही.
* `create_offline_packages.py` मधील `ensure_seven_z()` फंक्शन दर वेळी `7z`/`7za` कार्यरत आहे का याची तपासणी करते आणि तो नसल्यास किंवा करप्ट असल्यास आपोआप `DEBIAN_FRONTEND=noninteractive apt-get update -qq && apt-get install -y -qq --reinstall p7zip-full` चालवून पुन्हा इन्स्टॉल/दुरुस्त करते.
* `PathoLab_Pro_Setup.exe` नेहमी पडताळलेल्या `7z` नेच पॅक व `7z t` ने तपासले जाते.

---

## 🔒 कायमस्वरूपी लॉक केलेल्या कोर सिस्टीम (Locked Core Modules)
1. `src/core/qrPaymentPolicy.ts`: UPI QR रक्कम सुरक्षा, कॅन्सल/₹०/मिसमॅच ब्लॉक, १००% ऑफलाइन QR.
2. `src/core/reportUiRules.ts`: निळे `↑` आणि पिवळे `↓` पेज-शिफ्ट बाण स्क्रीनवर नेहमी दिसतील व कागदाच्या बाहेर (print/PDF/Word मध्ये कधीही येणार नाहीत).
3. `src/core/coreSystemPolicy.ts`: १००% ऑफलाइन मोड, झिरो डेटा लॉस (कधीही रुग्णांचे रिपोर्ट/बिल ऑटो-डिलीट होणार नाहीत), `DD-MM-YYYY` डीफॉल्ट तारीख फॉरमॅट, `Code 128B` उभा बारकोड (प्रत्येक पानावर), `25/25/12/38` कॉलम माप व `Reference Range` हेडर, आणि सुरक्षित स्वयं-दुरुस्ती (`runCoreSelfCheckAndRepair()`).
4. `src/core/offlineErrorQueue.ts`: इंटरनेट नसतानाही किंवा असताना सर्व त्रुटी स्थानिकपणे (`patholab_offline_error_queue_v1`) रुग्णांची वैयक्तिक माहिती काढून नोंदवल्या जातात; १-क्लिकने Copy / Download JSON करता येते आणि नेटवर्क उपलब्ध असल्यास (फक्त HTTP सर्व्हर असल्यास) सिंकचा प्रयत्न होतो.


