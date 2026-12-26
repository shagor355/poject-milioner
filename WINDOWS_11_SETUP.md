# 24moneybd - Multi Mobile Browser Pro (Windows 11 Electron Guide)

## বাংলায় ৩ ধাপে Windows 11 পিসিতে রান করার নিয়ম

১. **Node.js ইন্সটল করুন (যদি আগে থেকে না থাকে):**
   - https://nodejs.org থেকে **Node.js 22 LTS** ডাউনলোড করে ইন্সটল করুন।

২. **প্রজেক্টটি আপনার Windows 11 পিসিতে ডাউনলোড/এক্সট্র্যাক্ট করুন:**
   - AI Studio থেকে কোডটি ডাউনলোড (Export / Download ZIP বা GitHub) করে আপনার পিসির যেকোনো ফোল্ডারে আনজিপ করুন।

৩. **এক ক্লিকে চালু করুন:**
   - ফোল্ডারের ভেতরে **`Run-Windows11-Desktop.bat`** ফাইলটিতে ডাবল-ক্লিক করুন।
   - প্রথমবার অটোমেটিক `npm install`, `electron`, এবং UI বিল্ড হয়ে সরাসরি **Windows 11 Native Chromium Desktop App** ওপেন হবে।
   - প্রতিবার চালু করলে প্রতিটি প্রোফাইল (`persist:browser-01` .. `persist:browser-XX`) আসল Chromium সেশন হিসেবে খুলবে—**PR.Social, YouTube, Instagram, Google, Aviso, SEO-Fast, VBoost, VKTarget** সব সাইটে ১০০% আসল ব্রাউজিং, লগইন, প্রক্সি ও কুকি সেভ থাকবে।

## Windows 11 `.exe` Installer বানাতে চাইলে
- **`Build-Windows11-EXE.bat`** ফাইলটিতে ডাবল-ক্লিক করুন।
- বিল্ড শেষ হলে `release/` ফোল্ডারে Windows 11 `.exe` ইনস্টলার এবং পোর্টেবল `.exe` তৈরি হয়ে যাবে।

## Manual Terminal Commands (Optional)
```cmd
npm run electron:setup
npm run build
npm run electron:dev
```
