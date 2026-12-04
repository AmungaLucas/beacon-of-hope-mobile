// Bible versions streamed online through the Beacon of Hope API
// (/bible/passage, licensed via API.BIBLE). The open-source offline bibles
// (KJV English, Biblica Neno Swahili) ship in the app bundle under the ids
// 'en' and 'sw' — see assets/private-bible and scripts/import-bibles.mjs.
// 'msg' stays listed but the API answers 503 until The Message is provisioned
// for the server's API.BIBLE key; the screen shows that error gracefully.
export const apiBibleVersions = [
  {
    id: 'appniv',
    name: 'App NIV',
    short: 'App NIV',
    copyright:
      'Scripture taken from the New International Version®, NIV®. © 1973, 2011 by Biblica, Inc. Used with permission. Served via API.BIBLE.',
  },
  {
    id: 'esv',
    name: 'English Standard Version',
    short: 'ESV',
    copyright:
      'The Holy Bible, English Standard Version®. ESV® © 2001 by Crossway, a publishing ministry of Good News Publishers. Used with permission. Served via API.BIBLE.',
  },
  {
    id: 'msg',
    name: 'The Message',
    short: 'MSG',
    copyright:
      'The Message (MSG). Copyright © 1993, 2002, 2018 by Eugene H. Peterson. Served via API.BIBLE.',
  },
];

export const isApiBibleVersion = (version) => apiBibleVersions.some((item) => item.id === version);
