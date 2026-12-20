# Discipline: your habit tracker for your phone

Discipline is a small habit-tracking app that you put on your phone's Home Screen. It's a **web app** (a "PWA"). That means there's no App Store, no paid developer account and nothing to install on your Mac. Everything you enter is saved **on your phone only**, and it works with no internet.

**Status: built and tested, but not published.** Nothing has been put online. Hosting needs your yes first (see section 3).

## 1. What the app does now

- **Today screen**
  - A list of your habits with one-tap check-off.
  - A habit that needs several taps a day (like Skincare, twice) shows 1/2, 2/2, with an Undo.
  - A progress ring for the day.
  - Current and best streak for each habit.
  - Days a habit isn't scheduled never break its streak.
  - Previous and next day buttons, so you can open an earlier day and edit it the same way as today. Future days cannot be opened.
  - Your personal day runs from 5:00 AM to 5:00 AM Atlantic time. From 12:00 AM through 4:59 AM, the app still counts that as the previous day.
- **Starter habits**: 1 push-up, Skincare (2 times a day), Shower and Stretching. You can edit or delete all of them. They are added only the first time you open the app.
- **Wake-up time**: tap "I woke up now", or set the time yourself. One entry per day.
- **Daily check-in**: pick a mood from 1 to 5 and write one line about your day.
- **Habits**: add, edit, delete and reorder. Each has a name, emoji, colour, schedule (every day or chosen weekdays), how many times a day, and reminder times.
- **Stats**
  - 7-day and 30-day completion for each habit, plus streaks.
  - A calendar heatmap of the last 5 weeks, which you can filter to one habit. Tap a past day to open and edit it.
  - Your average wake-up time over 7 and 30 days, with how many days you logged.
  - Your average mood and your recent notes.
- **Settings**
  - Manage habits.
  - Backup (export and import).
  - Dark mode (Auto, Light or Dark).
  - Reminder sound test.
  - A list of phone alarms to set.
- **Works offline**, and has dark mode.
- No calendar files (.ics) are created anywhere in the app.

## 2. What's in this folder

- `index.html`: the page itself.
- `styles.css`: colours and layout. Light colours are at the top, dark-mode colours just below.
- `store.js`: saving your data, streak and stats maths, backup and restore.
- `alarm.js`: sound, voice, vibration and the phone-alarm links.
- `app.js`: the screens, and the timer that checks for reminders.
- `manifest.webmanifest`: the app's name and icons for the phone.
- `sw.js`: lets the app work offline. After you change any file, change `discipline-v4` to `discipline-v5` in this file so phones pick up the update.
- `icons/` and `make_icons.py`: the app icons, and a script that regenerates them.
- `features.md`, `screenshot*.png`, `README.md`: notes and pictures. Not needed for hosting.

## 3. Putting it online (free): needs your yes first

**Nothing has been published.** Phones only let you install a web app (and only allow offline mode and reminders) from a secure **https://** address, so the app has to be hosted somewhere first. Both options below are free and give you https.

**Recommended: GitHub Pages.** You already have a GitHub account (gurashish2301-stack).
1. On github.com, create a new repository, for example `discipline` (public is fine on the free plan).
2. Upload these files, keeping the `icons` folder inside: `index.html`, `styles.css`, `store.js`, `alarm.js`, `app.js`, `manifest.webmanifest`, `sw.js` and `icons`.
3. Open the repository's **Settings**, then **Pages**. Under "Branch", pick `main` and `/ (root)`, then Save.
4. After a minute or two it shows your address, like `https://gurashish2301-stack.github.io/discipline/`.

If your repository is public, anyone with the link could open the app, but they would only see an empty app. Your data never leaves your phone.

**Alternative: Netlify Drop** (https://app.netlify.com/drop). Drag this folder onto the page and you get an https:// address right away. You need a free Netlify account to keep the site. Cloudflare Pages is a similar free option.

## 4. Adding it to your Home Screen

Open the https:// link on your phone first.

**iPhone (must be Safari):**
1. Open **Safari** and go to the app's link.
2. Tap the **Share** button (the square with an arrow, at the bottom).
3. Scroll down and tap **Add to Home Screen**.
4. Check the name says "Discipline", then tap **Add**.
5. Open the app from the new icon from now on.

**Android (Chrome):**
1. Open **Chrome** and go to the app's link.
2. Tap the **three-dot menu** (top right).
3. Tap **Install app** (on some phones it says **Add to Home screen**).
4. Tap **Install**. The icon appears on your Home Screen or in your app list.

Important: on iPhone, the Home Screen app and Safari keep **separate** saved data. Pick one, the Home Screen app, and use only that. If you ever started in Safari first, use Export in Safari and Import in the Home Screen app to move your data over.

## 5. Backup and restore

Your data lives only in your phone's browser storage. If you delete the Home Screen app, clear website data, switch phones or change the app's web address, it's gone. So export a backup now and then.

**Back up:** Settings, then **Export backup**. The phone saves a file called `discipline-backup-YYYY-MM-DD.json` (the date is today's). It holds your habits, check-offs, check-ins and wake-up times, plus your dark-mode choice. On iPhone it may show a preview or ask where to save it. Choose **Save to Files** (iCloud Drive is a good place).

**Restore:** Settings, then **Import backup**, and choose the file. The app checks the file and shows what is in it (for example "3 habits, 33 days of check-offs"). It then asks **Replace** or **Cancel**. Nothing changes until you tap Replace, and Replace overwrites what's on the phone now. Files that aren't Discipline backups are refused.

## 6. Reminders: what works where

There are two kinds of reminder, and they work differently.

**A. The in-app alarm (the app must be open on screen).** In the habit editor, add reminder times (or use "Every N hours between X and Y", good for water). While the app is open, it checks every 20 seconds. At a reminder time, if the habit is scheduled today and not finished, a full-screen card appears with **Done / Snooze 10 min / Dismiss**. It also speaks "Time for Skincare" and beeps. Each reminder time rings at most once a day (a snoozed one rings again after 10 minutes). The first time you open the app, tap anything once, because phones only allow sound after a tap. Settings has an **Allow sound (test)** button to check you can hear it.
- **iPhone:** it speaks and beeps but **can't vibrate**, because iPhone web apps aren't allowed to.
- **Android:** it speaks, beeps and vibrates.

**B. A real Clock alarm (works when the app is closed).** A web app can't wake your phone by itself (that would need a push server, which this app doesn't have). So for reminders while the app is closed, you set a phone alarm. The app helps:
- **iPhone:** each reminder time has a **Set iPhone alarm** button. It runs a Shortcut you create once (see section 7), which makes the alarm in the Clock app.
- **Android:** each reminder time has a **Set Android alarm (experimental)** button. It asks the Clock app to make the alarm. Chrome may block this, so treat it as a try-it button.
- **Fallback on both:** Settings has a list called **Phone alarms to set**. It shows every reminder as a time and a habit name. Open the Clock app and set a repeating alarm for each by hand.

Without a Clock alarm, neither phone can remind you while the app is closed.

## 7. One-time iPhone setup: the "Discipline Alarm" shortcut

Do this once on your iPhone. The app's **Set iPhone alarm** buttons send the text `HH:MM|Habit name` (for example `09:00|Skincare`) to a Shortcut called **Discipline Alarm**.

1. Open the **Shortcuts** app and tap the **+** (top right) to make a new shortcut.
2. Tap the name at the top and rename it to exactly **Discipline Alarm** (same capital letters, one space).
3. Make sure it takes text as its input. The app sends text into the built-in **Shortcut Input**. If you see a line at the top saying "Receive ... input from ...", set it to **Text** (or **Any**), and if you see a choice of where it comes from, leave the default. If you see no such line, that's fine.
4. Tap **Add Action**, search for **Split Text** and add it.
5. In Split Text, tap the "Text" field and choose **Shortcut Input**.
6. In Split Text, change "New Lines" to **Custom** and type a vertical bar **|** as the separator.
7. Add the action **Get Item from List** and set it to **First Item** (of the Split Text result).
8. Add the action **Set Variable** and name the variable **Time**.
9. Add another **Get Item from List**, and set it to **Last Item** (of the Split Text result, not of Time).
10. Add another **Set Variable** and name it **Label**.
11. Add the Clock action **Create Alarm**.
12. In Create Alarm, set the **Time** to the **Time** variable and the **Label** to the **Label** variable. If Create Alarm shows a **Repeat** option, set it to every day.
13. Tap **Done**.
14. Test it from the app: open a habit's editor, add a reminder time, and tap **Set iPhone alarm**. When your iPhone asks, allow **Shortcuts** and allow it to **create alarms**. Then open the Clock app and check the alarm is there with the right time and name.

**Not confirmed on a real iPhone yet (I could only test the app, not your iPhone):**
- Whether **Create Alarm** accepts the text "09:00" directly as its Time. If it complains or picks the wrong time, add the action **Get Dates from Input** after step 8, feeding it the Time variable, and use its result as the alarm time.
- Whether **Create Alarm** has a **Repeat** option on your iOS version. If it doesn't, the alarm will ring once, so open it in the Clock app once and set it to repeat every day.
- The exact wording of the Shortcuts actions and prompts can differ slightly between iOS versions.
- Whether the alarm needs to be **edited or deleted in the Clock app** when you change or remove a reminder in Discipline. I expect it does: the app can only add alarms, it can't change or remove ones it already made. So if you change a time, delete the old alarm in Clock.
- Whether running the Shortcut from a Home Screen web app opens the Shortcuts app for a second before returning.
- Whether the backup file saves cleanly on your iPhone when the app is opened from the Home Screen. If it just shows a page of text, use Share, then **Save to Files**.

Likewise, the Android alarm button and the vibration are **not confirmed on a real Android phone**.

## 8. Changing the look and wording later

- App name: `"name"` and `"short_name"` in `manifest.webmanifest`, the `<title>` and the iPhone title tag in `index.html`, and "Discipline" in the headers in `app.js`.
- Colours: the top of `styles.css` (light) and the dark-mode blocks right below it.
- Starter habits: `seedHabits()` in `store.js`.
- Day boundary: `DAY_START_HOUR` and `DAY_TZ` in `store.js` (5:00 AM Atlantic).
- What the phone says out loud: `speakText()` in `app.js`.
- Always bump the cache name in `sw.js` after any change.
