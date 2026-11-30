# Piano falling tiles

נגן "תווים נופלים" ללימוד שירים בפסנתר: טוענים קובץ MIDI או הקלטה, והתווים יורדים על מקלדת מלאה.

**פתיחה:** https://eliyamelamed1.github.io/piano-falling-tiles/

- השירים נשמרים בדפדפן (IndexedDB), כלומר בכל מכשיר בנפרד.
- כשהנגן פתוח מתוך Claude, הרשימה מסתנכרנת בחשבון וסימון "למדתי" מתעדכן ב-Notion. מחוץ ל-Claude זה מדלג על זה.

## עוד
- 🧠 מצב זיכרון, תרגול בקטעים (`practice.js`), תרגול אקורדים (`chords.js`).

## ⏸ המתנה
כפתור "⏸ המתנה": השיר עוצר על התו הבא עד שתנגן אותו. חיבור ב⚙: 🎹 פסנתר (Bluetooth / USB) או 🎤 מיקרופון.
- **MIDI / Bluetooth:** קלידים עם USB, או Bluetooth אחרי שהתאמת אותם למחשב. מזהה כל קליד, ובאקורד צריך את כולו. עובד ב-Chrome/Edge במחשב; באייפון דרך האפליקציה MIDIWeb Browser.
- **מיקרופון:** מקשיב לפסנתר. הכי טוב בחדר שקט.

## טסטים
```
pip install playwright && playwright install chromium
python3 tests/test_player.py
python3 tests/test_wait.py
python3 tests/test_unsure.py http://127.0.0.1:8099/index.html
```
`test_wait.py` מדמה פסנתר MIDI (תו נכון ותו שגוי), במחשב ובנייד. `test_unsure.py` בודק את מצבי האריחים הלא בטוחים.
בודק מחשב (1526px) ונייד (390px): טעינת MIDI, ציור המקלדת והאריחים, שמירה ברשימה אחרי רענון, בלי גלילה הצידה ובלי שגיאות.
