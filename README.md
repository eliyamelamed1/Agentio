# Piano falling tiles

נגן "תווים נופלים" ללימוד שירים בפסנתר: טוענים קובץ MIDI או הקלטה, והתווים יורדים על מקלדת מלאה.

**פתיחה:** https://eliyamelamed1.github.io/piano-falling-tiles/

- השירים נשמרים בדפדפן (IndexedDB), כלומר בכל מכשיר בנפרד.
- כשהנגן פתוח מתוך Claude, הרשימה מסתנכרנת בחשבון וסימון "למדתי" מתעדכן ב-Notion. מחוץ ל-Claude זה מדלג על זה.

## טסטים
```
pip install playwright && playwright install chromium
python3 tests/test_player.py
```
בודק מחשב (1526px) ונייד (390px): טעינת MIDI, ציור המקלדת והאריחים, שמירה ברשימה אחרי רענון, בלי גלילה הצידה ובלי שגיאות.
