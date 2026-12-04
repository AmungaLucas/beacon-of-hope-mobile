# Offline Scripture attribution

The shipped open Scripture pack is `assets/bibles/offline.json`. It contains
only the editions below. The old NIV/SRUV JSON bundle and private XML import
scripts have been removed from the current tree. Developer-local old imports
cannot replace the shipped open pack.

## World English Bible (WEB)

World English Bible, Protestant edition (`engwebp`). The Scripture text is in
the public domain. “World English Bible” is a trademark of eBible.org. The
wording is unmodified; the publisher's verse-per-line export is indexed for
offline reading.

- Publisher: https://ebible.org/details.php?id=engwebp
- Notice: https://ebible.org/engwebp/copyright.htm
- Source: https://ebible.org/Scriptures/engwebp_vpl.zip

## King James Version (KJV)

The existing KJV import from the upstream mobile repository is retained and
relabelled with its own edition ID. Its source is eBible.org's standardized
1769 text. The wording is unchanged. eBible.org identifies it as public domain
outside the United Kingdom and explains the UK printing-rights exception.

- Publisher notice: https://ebible.org/details.php?id=eng-kjv
- Pinned source: mobile commit `43018c55098473ba4d332e11014abddd83cc0481`,
  `assets/private-bible/bible.json`, English rows only.

## Biblica® Open Kiswahili (Neno / ONEN)

Biblica® Toleo Wazi Neno: Bibilia Takatifu™.
Copyright © 1984, 1989, 2009, 2015 Biblica, Inc.

This translation is distributed under the Creative Commons Attribution-
ShareAlike 4.0 International license. The Scripture wording is unchanged.
Beacon of Hope converts the publisher's verse-per-line export to indexed
JSON for offline reading. This converted Scripture data is distributed under
the same CC BY-SA 4.0 license. Biblica's copyright, source information and
trademarks are retained. This format conversion is not an endorsement by
Biblica or eBible.org.

- Publisher notice: https://ebible.org/swhonen/copyright.htm
- License: https://creativecommons.org/licenses/by-sa/4.0/
- Source: https://ebible.org/Scriptures/swhonen_vpl.zip

The full attribution is embedded in each edition's metadata and is available
inside the reader and its text-size/details sheet, including while offline.
The license above applies to the Neno Scripture data; it does not change the
application's code license. Copied or redistributed Neno data must retain its
attribution, license reference and ShareAlike terms.

## Online editions

NIV and The Message must use an appropriately licensed provider. Their
complete text is not included in this offline pack. This update does not
configure or verify those online editions. Provider availability and caching
depend on the server configuration and its distribution terms.
