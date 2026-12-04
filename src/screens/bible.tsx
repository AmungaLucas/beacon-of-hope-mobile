import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRoute } from '@react-navigation/native';
import { goBack, navigate, type BibleParams } from '../navigation/actions';
import {
  apiBibleVersions,
  books,
  extractReferences,
  formatReference,
  isApiBibleVersion,
  type Verse,
  type Reference,
} from '@bhope/shared';
import { useApp } from '../lib/context';
import {
  bible,
  getBibleVersion,
  getAvailableBooks,
  getAvailableChapters,
  getChapterThoughtCounts,
  getPassage,
  getThoughtBadges,
  listBookmarks,
  searchBible,
} from '../lib/storage';
import {
  Body,
  Button,
  fonts,
  Icon,
  IconButton,
  Input,
  Label,
  LanguageSwitch,
  Screen,
  Sheet,
  useUi,
} from '../components/ui';
import { ScriptureSheet } from '../components/scripture-sheet';
export default function BibleScreen() {
  const { colors, styles } = useUi();
  const params = (useRoute().params ?? {}) as BibleParams;
  const {
    language: appLanguage,
    bibleLanguage: language,
    bibleVersion: version,
    setBibleVersion: chooseVersion,
    fontSize,
    setFontSize,
  } = useApp();
  const [bookId, setBookId] = useState(19);
  const [chapter, setChapter] = useState(23);
  const [verses, setVerses] = useState<Verse[]>([]);
  const [chapters, setChapters] = useState<number[]>([]);
  const [available, setAvailable] = useState<number[]>([]);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Verse[]>([]);
  const [picker, setPicker] = useState<'book' | 'chapter' | 'range' | 'version' | null>(null);
  const [bookQuery, setBookQuery] = useState('');
  const [loadedKey, setLoadedKey] = useState('');
  const key = `${version}:${bookId}:${chapter}`;
  const loading = loadedKey !== key;
  const [error, setError] = useState('');
  const [highlight, setHighlight] = useState<number | undefined>();
  const [highlightEnd, setHighlightEnd] = useState<number | undefined>();
  const [actions, setActions] = useState<Reference | null>(null);
  const route = useRoute();
  const reader = route.name === 'BibleReader';
  const sw = appLanguage === 'sw';
  const [options, setOptions] = useState(false);
  const [range, setRange] = useState<{ start: number; end: number } | null>(null);
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const [rangeError, setRangeError] = useState('');
  const [bookBadges, setBookBadges] = useState<Record<number, number>>({});
  const [verseBadges, setVerseBadges] = useState<Record<number, number>>({});
  const [chapterBadge, setChapterBadge] = useState(0);
  useFocusEffect(
    useCallback(() => {
      if (params.version) chooseVersion(params.version);
      if (params.book) {
        const id = Number(params.book);
        if (books.some((book) => book.id === id)) {
          setBookId(id);
          setChapter(Number(params.chapter) || 1);
          setHighlight(Number(params.verse) || undefined);
          setHighlightEnd(Number(params.verseEnd) || Number(params.verse) || undefined);
          setRange(
            Number(params.verseEnd) > Number(params.verse)
              ? { start: Number(params.verse), end: Number(params.verseEnd) }
              : null,
          );
        }
      }
    }, [params.book, params.chapter, params.verse, params.verseEnd, params.version, chooseVersion]),
  );
  useEffect(() => {
    let active = true;
    void getChapterThoughtCounts(bookId, chapter)
      .then((counts) => {
        if (!active) return;
        const map: Record<number, number> = {};
        for (const item of counts.verses) map[item.verse] = item.thoughts;
        setVerseBadges(map);
        setChapterBadge(counts.contributors);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [bookId, chapter, version, key]);
  useEffect(() => {
    let active = true;
    (async () => {
      const availableBooks = await getAvailableBooks(version);
      const selectedBook = availableBooks.includes(bookId) ? bookId : availableBooks[0];
      if (!selectedBook) {
        if (active) {
          setAvailable([]);
          setChapters([]);
          setVerses([]);
          setError('No books are available in this offline Bible. Update the app and try again.');
          setLoadedKey(key);
        }
        return;
      }
      if (selectedBook !== bookId) {
        if (active) setBookId(selectedBook);
        return;
      }
      const availableChapters = await getAvailableChapters(bookId, version);
      const selectedChapter = availableChapters.includes(chapter) ? chapter : availableChapters[0];
      if (!selectedChapter) throw new Error('This Bible book has no readable chapters.');
      if (selectedChapter !== chapter) {
        if (active) setChapter(selectedChapter);
        return;
      }
      const [passage, bookmarks] = await Promise.all([
        getPassage({ bookId, chapter }, version),
        listBookmarks(),
      ]);
      if (active) {
        setError('');
        setAvailable(availableBooks);
        setChapters(availableChapters);
        setVerses(passage);
        setSaved(
          new Set(
            bookmarks.map(
              (verse) => `${verse.version}:${verse.bookId}:${verse.chapter}:${verse.verse}`,
            ),
          ),
        );
        setLoadedKey(key);
      }
    void getThoughtBadges()
      .then((summary) => {
        if (!active) return;
        const map: Record<number, number> = {};
        for (const badge of summary.books) map[badge.bookId] = badge.contributors;
        setBookBadges(map);
      })
      .catch(() => undefined);
    })().catch((failure) => {
      if (active) {
        setVerses([]);
        setError(
          failure instanceof Error
            ? failure.message
            : isApiBibleVersion(version)
              ? sw
                ? 'Tafsiri hii hutumia mtandao. Angalia uunganisho wako na ujaribu tena.'
                : 'This translation streams online. Check your connection and try again.'
              : 'Your Bible library could not be opened.',
        );
        setLoadedKey(key);
      }
    });
    return () => {
      active = false;
    };
  }, [version, bookId, chapter, key, sw]);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (query.trim().length < 2) {
        setResults([]);
        return;
      }
      const reference = extractReferences(query)[0];
      (reference ? getPassage(reference, version) : searchBible(query, version))
        .then((items) => {
          if (active) setResults(items);
        })
        .catch((failure) => {
          if (active) {
            setResults([]);
            setError(failure instanceof Error ? failure.message : 'Search could not be completed.');
          }
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, version]);
  async function move(direction: number) {
    const index = chapters.indexOf(chapter) + direction;
    if (chapters[index]) {
      setChapter(chapters[index]);
      setHighlight(undefined);
      setHighlightEnd(undefined);
      setRange(null);
      return;
    }
    const book = available[available.indexOf(bookId) + direction];
    if (book) {
      const nextChapters = await getAvailableChapters(book, version);
      setBookId(book);
      setChapter(direction > 0 ? nextChapters[0] : nextChapters[nextChapters.length - 1]);
      setHighlight(undefined);
      setHighlightEnd(undefined);
      setRange(null);
    }
  }
  const book = books.find((item) => item.id === bookId)!;
  const versionMeta = getBibleVersion(version);
  const versionOptions = [
    ...bible.versions.map((item) => ({
      id: item.id,
      label: `${item.abbreviation ?? item.name} · offline`,
    })),
    ...apiBibleVersions.map((item) => ({ id: item.id, label: `${item.short} · online` })),
  ];
  const displayedVerses = range
    ? verses.filter((verse) => verse.verse >= range.start && verse.verse <= range.end)
    : verses;
  function chooseRange() {
    setRangeStart(String(range?.start ?? highlight ?? verses[0]?.verse ?? 1));
    setRangeEnd(String(range?.end ?? highlightEnd ?? verses.at(-1)?.verse ?? 1));
    setRangeError('');
    setPicker('range');
  }
  function applyRange() {
    const start = Number(rangeStart),
      end = Number(rangeEnd || rangeStart);
    if (
      !/^\d+$/.test(rangeStart) ||
      (rangeEnd && !/^\d+$/.test(rangeEnd)) ||
      start < 1 ||
      end < start ||
      !verses.some((v) => v.verse === start) ||
      !verses.some((v) => v.verse === end)
    ) {
      setRangeError(
        sw
          ? 'Chagua mwanzo na mwisho unaopatikana katika sura hii.'
          : 'Choose a valid start and end verse from this chapter.',
      );
      return;
    }
    setRange({ start, end });
    setHighlight(start);
    setHighlightEnd(end);
    setQuery('');
    setPicker(null);
  }
  const header = (
    <View
      style={{
        backgroundColor: colors.background,
        paddingHorizontal: 20,
        paddingTop: 10,
        paddingBottom: 14,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
        gap: 12,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {reader ? (
          <IconButton
            name="arrow-back"
            label={params.sourceNoteId ? 'Return to note' : 'Go back'}
            onPress={goBack}
          />
        ) : null}
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontFamily: fonts.serif, fontSize: reader ? 23 : 27, color: colors.ink }}>
            {sw ? 'Biblia yako.' : 'Your Bible.'}
          </Text>
          <Text
            numberOfLines={1}
            style={{ fontFamily: fonts.body, fontSize: 10, color: colors.muted }}
          >
            {versionMeta?.name}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Bible text size"
          onPress={() => setOptions(true)}
          style={{ minWidth: 36, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ fontFamily: fonts.serif, fontSize: 19, color: colors.ink }}>Aa</Text>
        </Pressable>
        <LanguageSwitch bibleOnly />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose Bible version"
          onPress={() => setPicker('version')}
          style={[
            styles.chip,
            {
              flex: 1,
              minHeight: 43,
              justifyContent: 'space-between',
              backgroundColor: colors.paper,
              borderWidth: 1,
              borderColor: colors.line,
            },
          ]}
        >
          <Text numberOfLines={1} style={[styles.chipText, { flexShrink: 1, fontSize: 12 }]}>
            {versionOptions.find((item) => item.id === version)?.label ?? version}
          </Text>
          <Icon name="chevron-down" size={13} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose Bible book"
          onPress={() => setPicker('book')}
          style={[
            styles.chip,
            {
              flex: 1.5,
              minHeight: 43,
              justifyContent: 'space-between',
              backgroundColor: colors.paper,
              borderWidth: 1,
              borderColor: colors.line,
            },
          ]}
        >
          <Text numberOfLines={1} style={[styles.chipText, { flexShrink: 1, fontSize: 14 }]}>
            {book[language]}
          </Text>
          <Icon name="chevron-down" size={13} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose chapter"
          onPress={() => setPicker('chapter')}
          style={[
            styles.chip,
            {
              minHeight: 43,
              justifyContent: 'space-between',
              backgroundColor: colors.paper,
              borderWidth: 1,
              borderColor: colors.line,
            },
          ]}
        >
          <Text style={[styles.chipText, { fontSize: 13 }]}>{chapter}</Text>
          <Icon name="chevron-down" size={13} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose verse range"
          onPress={chooseRange}
          style={[
            styles.chip,
            {
              flex: 1,
              minHeight: 43,
              justifyContent: 'space-between',
              backgroundColor: colors.paper,
              borderWidth: 1,
              borderColor: colors.line,
            },
          ]}
        >
          <Text numberOfLines={1} style={[styles.chipText, { flexShrink: 1 }]}>
            {range
              ? `${range.start}${range.end !== range.start ? `–${range.end}` : ''}`
              : sw
                ? 'Mistari yote'
                : 'All verses'}
          </Text>
          <Icon name="chevron-down" size={13} />
        </Pressable>
      </View>
      <Input
        accessibilityLabel="Search Bible"
        placeholder={
          sw ? 'Tafuta neno au rejeo · Yohana 1:1–10' : 'Search a word or passage · John 1:1–10'
        }
        value={query}
        onChangeText={setQuery}
        style={{
          minHeight: 42,
          fontSize: 13,
          paddingVertical: 9,
          backgroundColor: colors.soft,
          borderWidth: 0,
        }}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        {chapterBadge ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Community thoughts on ${book?.en} ${chapter}`}
            onPress={() => navigate('VerseThoughts', { bookId, chapter })}
            style={[styles.chip, { minHeight: 31, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.soft }]}
          >
            <Icon name="chatbubbles-outline" size={13} color={colors.green} />
            <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: colors.ink }}>
              {chapterBadge} {sw ? 'wachangiaji' : 'contributors'}
            </Text>
          </Pressable>
        ) : null}
        {versionOptions.map((item) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Bible version ${item.label}`}
            key={item.id}
            onPress={() => {
              chooseVersion(item.id);
              setRange(null);
              setHighlight(undefined);
              setHighlightEnd(undefined);
            }}
            style={[
              styles.chip,
              {
                minHeight: 31,
                paddingHorizontal: 11,
                backgroundColor: version === item.id ? colors.ink : colors.soft,
              },
            ]}
          >
            <Text
              style={[styles.chipText, { fontSize: 11 }, version === item.id && { color: '#fff' }]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
  return (
    <Screen
      safeTop
      safeBottom={reader}
      header={header}
      contentStyle={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: 24, gap: 16 }}
    >
      {query.trim().length >= 2 ? (
        <View style={{ gap: 14 }}>
          <View style={styles.row}>
            <Label>
              {results.length} {sw ? 'MATOKEO' : 'RESULTS'}
            </Label>
            <Pressable accessibilityRole="button" onPress={() => setQuery('')}>
              <Text style={styles.chipText}>{sw ? 'Funga' : 'Clear'}</Text>
            </Pressable>
          </View>
          {results.map((verse) => (
            <Pressable
              accessibilityRole="button"
              key={`${verse.bookId}:${verse.chapter}:${verse.verse}`}
              style={styles.card}
              onPress={() => {
                setBookId(verse.bookId);
                setChapter(verse.chapter);
                setHighlight(verse.verse);
                const found = extractReferences(query)[0];
                setHighlightEnd(found?.verseEnd ?? verse.verse);
                setRange(
                  found?.verseStart && found.verseEnd && found.verseEnd > found.verseStart
                    ? { start: found.verseStart, end: found.verseEnd }
                    : null,
                );
                setQuery('');
              }}
            >
              <Label>{formatReference({ ...verse, verseStart: verse.verse }, language)}</Label>
              <Body>{verse.text}</Body>
            </Pressable>
          ))}
          {!results.length ? <Body muted>No verses found in this library.</Body> : null}
        </View>
      ) : (
        <>
          {loading ? (
            <ActivityIndicator color={colors.ink} />
          ) : (
            <View style={{ gap: 2 }}>
              {displayedVerses.map((verse) => {
                const selected = saved.has(`${verse.version}:${bookId}:${chapter}:${verse.verse}`);
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Verse ${verse.verse}${selected ? ', saved' : ''}`}
                    key={verse.verse}
                    onPress={() => {
                      setHighlight(verse.verse);
                      setHighlightEnd(verse.verse);
                    }}
                    onLongPress={() =>
                      setActions({
                        bookId,
                        chapter,
                        verseStart: range?.start ?? verse.verse,
                        verseEnd: range?.end ?? verse.verse,
                      })
                    }
                    delayLongPress={450}
                    style={{
                      paddingHorizontal: 4,
                      paddingVertical: 5,
                      marginHorizontal: -4,
                      borderRadius: 12,
                      backgroundColor: selected
                        ? colors.soft
                        : highlight &&
                            verse.verse >= highlight &&
                            verse.verse <= (highlightEnd ?? highlight)
                          ? colors.selection
                          : 'transparent',
                      flexDirection: 'row',
                      gap: 8,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: fonts.bold,
                        fontSize: 10,
                        paddingTop: 6,
                        color: colors.muted,
                        width: 16,
                      }}
                    >
                      {verse.verse}
                    </Text>
                    <Text
                      selectable={false}
                      style={{
                        fontFamily: fonts.serif,
                        color: colors.ink,
                        fontSize,
                        lineHeight: fontSize * 1.55,
                        flex: 1,
                      }}
                    >
                      {verse.text}
                    </Text>
                    {selected ? (
                      <View style={{ paddingTop: 8 }}>
                        <Icon name="bookmark" size={12} color={colors.green} />
                      </View>
                    ) : null}
                    {verseBadges[verse.verse] ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Community thoughts on verse ${verse.verse}`}
                        onPress={(event) => {
                          event.stopPropagation();
                          navigate('VerseThoughts', { bookId, chapter, verse: verse.verse });
                        }}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingTop: 7 }}
                      >
                        <Icon name="chatbubbles-outline" size={13} color={colors.green} />
                        <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: colors.green }}>
                          {verseBadges[verse.verse]}
                        </Text>
                      </Pressable>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          )}
          {range ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setRange(null);
                setHighlight(undefined);
                setHighlightEnd(undefined);
              }}
              style={{ paddingVertical: 8 }}
            >
              <Text style={{ fontFamily: fonts.medium, color: colors.green, fontSize: 13 }}>
                {sw ? 'Soma sura nzima' : 'Read the whole chapter'}
              </Text>
            </Pressable>
          ) : null}
          <View style={styles.row}>
            <IconButton
              name="arrow-back"
              label="Previous chapter"
              onPress={() => {
                void move(-1).catch(() => setError('The previous chapter could not be opened.'));
              }}
            />
            <Label>{sw ? 'SHIKILIA MSTARI KWA CHAGUZI' : 'HOLD A VERSE FOR OPTIONS'}</Label>
            <IconButton
              name="arrow-forward"
              label="Next chapter"
              onPress={() => {
                void move(1).catch(() => setError('The next chapter could not be opened.'));
              }}
            />
          </View>
          {bible.sample ? (
            <Body muted>
              Sample Bible · Psalm 23, John 1:1–10, John 3:16, and Philippians 4:6–7.
            </Body>
          ) : (
            <Body muted>{versionMeta?.copyright}</Body>
          )}
        </>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Sheet
        visible={options}
        title={sw ? 'Ukubwa wa maandishi' : 'Text size'}
        onClose={() => setOptions(false)}
      >
        <View style={styles.row}>
          <Body>{sw ? 'Ukubwa wa maandishi' : 'Text size'}</Body>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <IconButton
              name="remove"
              label="Smaller Bible text"
              onPress={() => setFontSize(fontSize - 2)}
            />
            <IconButton
              name="add"
              label="Larger Bible text"
              onPress={() => setFontSize(fontSize + 2)}
            />
          </View>
        </View>
        <Body muted>{versionMeta?.copyright}</Body>
      </Sheet>
      <ScriptureSheet
        reference={actions}
        version={version}
        onOpenThoughts={(ref) => {
          setActions(null);
          navigate('VerseThoughts', {
            bookId: ref.bookId,
            chapter: ref.chapter,
            verse: ref.verseStart,
          });
        }}
        onClose={() => setActions(null)}
        sourceNoteId={params.sourceNoteId}
        showOpenBible={false}
        compactPreview
        onBookmarkChange={() => {
          void listBookmarks().then((items) =>
            setSaved(
              new Set(
                items.map(
                  (verse) => `${verse.version}:${verse.bookId}:${verse.chapter}:${verse.verse}`,
                ),
              ),
            ),
          );
        }}
      />
      <Sheet
        visible={picker === 'version'}
        title={sw ? 'Chagua toleo la Biblia' : 'Choose a Bible version'}
        onClose={() => setPicker(null)}
      >
        {[...bible.versions, ...apiBibleVersions].map((item) => (
          <Pressable
            accessibilityRole="button"
            key={item.id}
            onPress={() => {
              chooseVersion(item.id);
              setPicker(null);
            }}
            style={[styles.row, { paddingVertical: 10 }]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Body>{item.name}</Body>
              <Text style={{ fontFamily: fonts.body, fontSize: 11, color: colors.muted }}>
                {apiBibleVersions.some((online) => online.id === item.id)
                  ? sw
                    ? 'Mtandaoui — huhitaji mtandao'
                    : 'Online — needs a connection'
                  : sw
                    ? 'Nje ya mtandao — ipo kifaa-ni'
                    : 'Offline — stored on your device'}
              </Text>
            </View>
            {version === item.id ? <Icon name="checkmark" size={16} color={colors.green} /> : null}
          </Pressable>
        ))}
      </Sheet>
      <Sheet
        visible={picker === 'book'}
        title={sw ? 'Chagua kitabu' : 'Choose a book'}
        onClose={() => setPicker(null)}
      >
        <Input
          placeholder="Search books / Tafuta kitabu"
          value={bookQuery}
          onChangeText={setBookQuery}
        />
        {books
          .filter(
            (item) =>
              available.includes(item.id) &&
              item.aliases.some((alias) => alias.toLowerCase().includes(bookQuery.toLowerCase())),
          )
          .map((item) => (
            <Pressable
              accessibilityRole="button"
              key={item.id}
              onPress={() => {
                setBookId(item.id);
                setChapter(1);
                setPicker(null);
                setHighlight(undefined);
                setHighlightEnd(undefined);
                setRange(null);
              }}
              style={[styles.row, { paddingVertical: 9 }]}
            >
              <Body>{item[language]}</Body>
              <Text style={{ fontFamily: fonts.body, fontSize: 12, color: colors.muted }}>
                {item[language === 'en' ? 'sw' : 'en']}
              </Text>
              {bookBadges[item.id] ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 'auto' }}>
                  <Icon name="chatbubbles-outline" size={12} color={colors.green} />
                  <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: colors.green }}>
                    {bookBadges[item.id]}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          ))}
      </Sheet>
      <Sheet visible={picker === 'chapter'} title={book[language]} onClose={() => setPicker(null)}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {chapters.map((number) => (
            <Pressable
              accessibilityRole="button"
              key={number}
              onPress={() => {
                setChapter(number);
                setPicker(null);
                setHighlight(undefined);
                setHighlightEnd(undefined);
                setRange(null);
              }}
              style={[
                styles.chip,
                {
                  width: 49,
                  justifyContent: 'center',
                  backgroundColor: chapter === number ? colors.ink : colors.soft,
                },
              ]}
            >
              <Text style={[styles.chipText, chapter === number && { color: '#fff' }]}>
                {number}
              </Text>
            </Pressable>
          ))}
        </View>
      </Sheet>
      <Sheet
        visible={picker === 'range'}
        title={sw ? 'Chagua mistari' : 'Choose verse range'}
        onClose={() => setPicker(null)}
      >
        <Body>
          {book[language]} {chapter}
        </Body>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1, gap: 8 }}>
            <Label>{sw ? 'MWANZO' : 'FROM VERSE'}</Label>
            <Input
              accessibilityLabel="From verse"
              value={rangeStart}
              onChangeText={setRangeStart}
              keyboardType="number-pad"
            />
          </View>
          <View style={{ flex: 1, gap: 8 }}>
            <Label>{sw ? 'MWISHO' : 'TO VERSE'}</Label>
            <Input
              accessibilityLabel="To verse"
              value={rangeEnd}
              onChangeText={setRangeEnd}
              keyboardType="number-pad"
            />
          </View>
        </View>
        {rangeError ? <Text style={styles.error}>{rangeError}</Text> : null}
        <Button onPress={applyRange}>{sw ? 'Soma mistari hii' : 'Read this passage'}</Button>
        <Button
          secondary
          onPress={() => {
            setRange(null);
            setPicker(null);
            setHighlight(undefined);
            setHighlightEnd(undefined);
          }}
        >
          {sw ? 'Sura nzima' : 'Read whole chapter'}
        </Button>
      </Sheet>
    </Screen>
  );
}
