# دليل تفعيل الدخول المباشر + Cloud Functions + إشعارات FCM

تم تجهيز مشروع **المقبولي أونلاين** بجميع الميزات المطلوبة مع ملفات الخادم الجاهزة للنشر في مجلد `/functions`.

## 1. تفعيل الدخول المباشر برقم الهاتف (بدون Google)
في لوحة **Firebase Console**:
1. افتح المشروع `gen-lang-client-0640457462`.
2. اذهب إلى **Authentication → Sign-in method**.
3. فعّل خيار **Anonymous** ثم اضغط **Save**.
- ستظل **لوحة الإدارة والموظفين** محمية حصراً بحساب Google الموثّق (`email_verified == true`).

## 2. نشر Cloud Functions (اختياري — يتطلب خطة Blaze في Firebase)
مجلد `/functions` يحتوي على دوال آمنة لنقل التحقق من `PIN` واعتماد التغذية وإرسال إشعارات `FCM` إلى الخادم:
```bash
cd functions
npm install
npm run build
npx firebase-tools deploy --only functions
```

## 3. تفعيل إشعارات Android الخارجية (FCM) عند إغلاق التطبيق
1. أضف تطبيق Android في **Firebase Console** بالحزمة:
   `com.almaqbouli.online`
2. حمّل ملف `google-services.json` وضعه في:
   `android/app/google-services.json`
3. ادفع التحديثات إلى GitHub لبناء APK جديد من تبويب **Actions → Releases**.
