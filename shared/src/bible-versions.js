// Bible versions streamed online through the Beacon of Hope API
// (/bible/passage, licensed via API.BIBLE). The open-source offline bibles
// (WEB, KJV and Biblica Neno Swahili) use distinct edition IDs in
// assets/bibles/offline.json. en/sw remain language selectors for older callers.
// The Message is not provisioned for the server's API.BIBLE key — Amplified
// and NLT are (verified against /v1/bibles on 2026-12-04).
export const apiBibleVersions = [
  {
    id: 'appniv',
    name: 'App NIV',
    short: 'App NIV',
    copyright:
      'Scripture taken from the New International Version®, NIV®. © 1973, 2011 by Biblica, Inc. Used with permission. Served via API.BIBLE.',
  },
  {
    id: 'amp',
    name: 'Amplified Bible',
    short: 'AMP',
    copyright:
      'Scripture quotations taken from the Amplified® Bible (AMP), Copyright © 2015 by The Lockman Foundation. Used with permission. Served via API.BIBLE.',
  },
  {
    id: 'nlt',
    name: 'New Living Translation',
    short: 'NLT',
    copyright:
      'Scripture quotations marked (NLT) are taken from the Holy Bible, New Living Translation, copyright © 1996, 2004, 2015 by Tyndale House Foundation. Used by permission of Tyndale House Publishers, Inc. Served via API.BIBLE.',
  },
];

export const isApiBibleVersion = (version) => apiBibleVersions.some((item) => item.id === version);
