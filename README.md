# Receptionist Tracker

A small static web app for receptionists of local brands to log inquiries from Meta ads and Messenger, track bookings and sales in PHP, and make sure every paid sale gets a Meta order in the Meta Business Suite inbox. It also collects daily feedback for marketing.

## Screens

* **Leads**: add, search, filter, edit and delete leads. Each lead shows its next action.
* **Dashboard**: totals by date range and brand, a table by lead source and a table of reasons leads did not convert.
* **Daily feedback**: what customers asked and said each day.
* **Guide and setup**: daily steps, Meta order steps, brand and receptionist lists, CSV export, JSON backup and import.

## Data

Data is stored in Cloud Firestore and shared by everyone who opens the app. **This is a testing version with no sign in**: anyone with the link can read and change the data until the expiry date in `firestore.rules`. Do not enter real customer information. Add Firebase Auth and tighten the rules before real use.

Deploy the rules with `firebase deploy --only firestore:rules`.

## Run locally

No build step and no dependencies. Serve the folder with any static server, for example:

```
python -m http.server 8000
```

Then open http://localhost:8000.

## Tests

```
node --test
```

## Deploy

Deploy the folder to Vercel as a static site. `vercel.json` sets security headers, including a strict Content Security Policy that allows only this site, Google Fonts and Firebase.

All names in the app are placeholders.
