# IDcardAutomationJNTUA

Browser-based ID card generator for JNTUA College of Engineering, Ananthapuramu. Open `index.html`; there is nothing to build, but an internet connection is needed for the libraries and fonts.

- `index.html`: the page, and the ID card itself in `<template id="cardTemplate">`
- `css/card.css`: the approved card layout. Leave this alone when restyling the site.
- `css/site.css`: everything around the card
- `js/students.js`: reads students and dates of birth from Excel
- `js/app.js`: previews, image matching and downloads

In bulk, each image is matched by the file name in the Photo or Signature column, or else by a file named with the student's admission number (`24001F0057.jpg`).
