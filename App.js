import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Contacts from 'expo-contacts';
import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

const contacts = [
  { id: '1', name: 'Mum', subtitle: 'Mobile · 07700 900 101', initials: 'M', color: '#f4c9bd', favorite: true, ringId: '4' },
  { id: '2', name: 'Jamie Wilson', subtitle: 'Mobile · 07700 900 204', initials: 'JW', color: '#c9d8f6', favorite: true, ringId: '2' },
  { id: '3', name: 'Alex Morgan', subtitle: 'Mobile · 07700 900 315', initials: 'AM', color: '#d8cee9', favorite: false, ringId: null },
  { id: '4', name: 'Grandad', subtitle: 'Mobile · 07700 900 406', initials: 'G', color: '#cbe0ce', favorite: true, ringId: '5' },
  { id: '5', name: 'Sam Patel', subtitle: 'Mobile · 07700 900 572', initials: 'SP', color: '#f1d8a9', favorite: false, ringId: null },
  { id: '6', name: 'Taylor Reed', subtitle: 'Mobile · 07700 900 683', initials: 'TR', color: '#c7e4e0', favorite: false, ringId: null },
];

const tracks = [
  { id: '1', title: 'The Sunny Side', artist: 'Maya Rose', group: 'Recorded artists', kind: 'song', plays: '2.4m', color: '#e8a96a' },
  { id: '2', title: 'Little Wins', artist: 'The Paper Planes', group: 'Independent artists', kind: 'song', plays: '18k', color: '#97b5dd' },
  { id: '3', title: 'Tiny Dance Break', artist: 'Loop Lab', group: 'Independent artists', kind: 'song', plays: '8.2k', color: '#c0a3db' },
  { id: '4', title: 'Sunday Kitchen', artist: 'Maya Rose', group: 'Recorded artists', kind: 'song', plays: '940k', color: '#9cbf9d' },
  { id: '5', title: 'Old Telephone', artist: 'TuneMe Archive', group: 'Archived sounds', kind: 'sound', plays: 'Classic', color: '#e2a99d' },
  { id: '6', title: 'Cheeky Squeak', artist: 'TuneMe Archive', group: 'Archived sounds', kind: 'sound', plays: 'Popular', color: '#ebc46e' },
];

const sampleOptions = [
  { id: 'beat', label: 'Bouncy beat', icon: '◉', color: '#e8a96a' },
  { id: 'synth', label: 'Bright synth', icon: '〰', color: '#9c84cc' },
  { id: 'bell', label: 'Tiny bells', icon: '♬', color: '#65aaa1' },
  { id: 'voice', label: 'Voice tag', icon: '◖', color: '#df8d82' },
  { id: 'bass', label: 'Warm bass', icon: '▰', color: '#829bcc' },
  { id: 'clap', label: 'Hand claps', icon: '✳', color: '#d2a546' },
];

const ink = '#18221f';
const muted = '#75817b';
const green = '#1f7457';
const STORAGE_KEY = 'tuneme.app.state.v1';

function ActionButton({ label, onPress, variant = 'primary', icon }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.actionButton, variant === 'secondary' && styles.secondaryButton]}
    >
      <Text style={[styles.actionIcon, variant === 'secondary' && styles.secondaryText]}>{icon}</Text>
      <Text style={[styles.actionText, variant === 'secondary' && styles.secondaryText]}>{label}</Text>
    </TouchableOpacity>
  );
}

function TrackRow({ track, selected, inActiveSlots, canLink, onSelect, onPreview, onToggleSlot }) {
  return (
    <View style={styles.trackRow}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Preview ${track.title}`}
        onPress={onPreview}
        style={[styles.albumArt, { backgroundColor: track.color }]}
      >
        <Text style={styles.albumGlyph}>{track.kind === 'song' ? '♫' : '◖'}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.trackInfo} onPress={onSelect}>
        <Text style={styles.trackTitle}>{track.title}</Text>
        <Text style={styles.trackArtist}>{track.artist} · {track.plays} plays</Text>
      </TouchableOpacity>
      {canLink && (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onSelect}
          style={[styles.addTrackButton, selected && styles.addTrackButtonSelected]}
        >
          <Text style={[styles.addTrackText, selected && styles.addTrackTextSelected]}>
            {selected ? 'Linked' : 'Link'}
          </Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={inActiveSlots ? `Remove ${track.title} from active slots` : `Add ${track.title} to active slots`}
        onPress={onToggleSlot}
        style={[styles.slotButton, inActiveSlots && styles.slotButtonActive]}
      >
        <Text style={[styles.slotButtonText, inActiveSlots && styles.slotButtonTextActive]}>
          {inActiveSlots ? '★' : '+'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('contacts');
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [selectedContactId, setSelectedContactId] = useState(null);
  const [deviceContacts, setDeviceContacts] = useState(contacts);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isAddContactOpen, setIsAddContactOpen] = useState(false);
  const [isCallTrackPickerOpen, setIsCallTrackPickerOpen] = useState(false);
  const [newContactName, setNewContactName] = useState('');
  const [newContactNumber, setNewContactNumber] = useState('');
  const [contactRings, setContactRings] = useState(
    Object.fromEntries(contacts.filter((contact) => contact.ringId).map((contact) => [contact.id, contact.ringId])),
  );
  const [libraryType, setLibraryType] = useState('Songs');
  const [libraryGroup, setLibraryGroup] = useState('All');
  const [librarySearch, setLibrarySearch] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [activeTrackIds, setActiveTrackIds] = useState([]);
  const [message, setMessage] = useState('');
  const [composition, setComposition] = useState([]);
  const [ringtoneName, setRingtoneName] = useState('');
  const [savedRingtone, setSavedRingtone] = useState('');
  const [savedMixes, setSavedMixes] = useState([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((value) => {
      if (value) {
        try {
          const saved = JSON.parse(value);
          if (saved.contactRings) setContactRings(saved.contactRings);
          if (saved.activeTrackIds) setActiveTrackIds(saved.activeTrackIds.slice(0, 4));
          if (saved.savedMixes) setSavedMixes(saved.savedMixes);
          if (saved.deviceContacts) setDeviceContacts(saved.deviceContacts);
        } catch {
          // Ignore malformed local state and keep the app usable.
        }
      }
      setHydrated(true);
    });
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({
      contactRings,
      activeTrackIds,
      savedMixes,
      deviceContacts,
    }));
  }, [contactRings, activeTrackIds, savedMixes, deviceContacts, hydrated]);

  const selectedContact = deviceContacts.find((contact) => contact.id === selectedContactId) ?? null;
  const filteredContacts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return deviceContacts.filter((contact) => {
      const matchesQuery = !normalizedQuery || contact.name.toLowerCase().includes(normalizedQuery);
      return matchesQuery && (!favoritesOnly || contact.favorite);
    });
  }, [deviceContacts, favoritesOnly, query]);
  const visibleTracks = tracks.filter((track) => {
    const matchesType = libraryType === 'Songs' ? track.kind === 'song' : track.kind === 'sound';
    const matchesGroup = libraryGroup === 'All' || track.group === libraryGroup;
    const normalizedSearch = librarySearch.trim().toLowerCase();
    const matchesSearch = !normalizedSearch
      || track.title.toLowerCase().includes(normalizedSearch)
      || track.artist.toLowerCase().includes(normalizedSearch);
    return matchesType && matchesGroup && matchesSearch;
  });
  const activeTracks = activeTrackIds.map((id) => tracks.find((track) => track.id === id)).filter(Boolean);
  const searchableTracks = tracks.filter((track) => {
    const normalizedSearch = activeSearch.trim().toLowerCase();
    return !normalizedSearch
      || track.title.toLowerCase().includes(normalizedSearch)
      || track.artist.toLowerCase().includes(normalizedSearch);
  });

  function showMessage(text) {
    setMessage(text);
  }

  async function syncDeviceContacts() {
    const permission = await Contacts.requestPermissionsAsync();
    if (permission.status !== 'granted') {
      showMessage('Contacts permission was not granted. TuneMe can still use the contacts shown here.');
      return;
    }

    const result = await Contacts.getContactsAsync({
      fields: [Contacts.Fields.PhoneNumbers],
      pageSize: 150,
    });
    const imported = result.data
      .filter((contact) => contact.name && contact.phoneNumbers?.length)
      .slice(0, 80)
      .map((contact, index) => {
        const name = contact.name.trim();
        const number = contact.phoneNumbers[0].number || 'No number';
        return {
          id: `device-${contact.id || index}`,
          name,
          subtitle: `Mobile · ${number}`,
          initials: name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase(),
          color: ['#f4c9bd', '#c9d8f6', '#d8cee9', '#cbe0ce', '#f1d8a9', '#c7e4e0'][index % 6],
          favorite: false,
          ringId: null,
        };
      });

    if (imported.length) {
      setDeviceContacts(imported);
      showMessage(`Imported ${imported.length} contacts from this device.`);
    } else {
      showMessage('No contacts with phone numbers were found.');
    }
  }

  function addContact() {
    const name = newContactName.trim();
    const number = newContactNumber.trim();
    if (!name || !number) {
      showMessage('Enter both a contact name and a phone number.');
      return;
    }
    const id = `manual-${Date.now()}`;
    setDeviceContacts((current) => [{
      id,
      name,
      subtitle: `Mobile · ${number}`,
      initials: name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase(),
      color: '#d9e7de',
      favorite: false,
      ringId: null,
    }, ...current]);
    setNewContactName('');
    setNewContactNumber('');
    setIsAddContactOpen(false);
    showMessage(`${name} was added.`);
  }

  function startCall(mode, selectedTrackId = null) {
    if (!selectedContact) return;
    const ringId = selectedTrackId || contactRings[selectedContact.id];
    const ringTitle = mode === 'music'
      ? tracks.find((track) => track.id === ringId)?.title
      : 'the standard TuneMe ring';
    showMessage(`${mode === 'music' ? 'Music ring' : 'Standard call'} preview for ${selectedContact.name}: ${ringTitle}.`);
  }

  function linkTrack(track) {
    if (!selectedContact) {
      showMessage('Open a contact first, then choose a track to link their ring tune.');
      setTab('contacts');
      return;
    }
    setContactRings((current) => ({ ...current, [selectedContact.id]: track.id }));
    showMessage(`“${track.title}” is now linked to ${selectedContact.name}.`);
  }

  function toggleActiveTrack(track) {
    if (activeTrackIds.includes(track.id)) {
      setActiveTrackIds((current) => current.filter((id) => id !== track.id));
      showMessage(`“${track.title}” removed from your active slots.`);
      return;
    }
    if (activeTrackIds.length >= 4) {
      showMessage('Your four active slots are full. Remove a track before adding another.');
      return;
    }
    setActiveTrackIds((current) => [...current, track.id]);
    showMessage(`“${track.title}” added to your active slots.`);
  }

  function toggleSample(sampleId) {
    setComposition((current) => (
      current.includes(sampleId)
        ? current.filter((id) => id !== sampleId)
        : [...current, sampleId]
    ));
    setSavedRingtone('');
  }

  function saveRingtone() {
    if (composition.length === 0) {
      showMessage('Add at least one sound layer to build a ringtone.');
      return;
    }
    const name = ringtoneName.trim() || 'My new ringtone';
    setSavedMixes((current) => [{
      id: `mix-${Date.now()}`,
      name,
      sampleIds: composition,
    }, ...current.filter((mix) => mix.name !== name)].slice(0, 20));
    setSavedRingtone(name);
    showMessage(`“${name}” is saved on this device.`);
  }

  function renderContactList() {
    return (
      <>
        <View style={styles.topBar}>
          <View>
            <Text style={styles.brand}>tuneme<Text style={styles.brandDot}>.</Text></Text>
            <Text style={styles.topCaption}>YOUR PEOPLE, YOUR SOUND</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => setIsProfileOpen(true)}
            style={styles.profileButton}
          >
            <Text style={styles.profileGlyph}>T</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.pageHeadingRow}>
          <View>
            <Text style={styles.pageTitle}>Contacts</Text>
            <Text style={styles.pageSubtitle}>Call someone. Make it sound like you.</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Add contact"
            onPress={() => setIsAddContactOpen(true)}
            style={styles.addContactButton}
          >
            <Text style={styles.addContactGlyph}>＋</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.searchBox}>
          <Text style={styles.searchGlyph}>⌕</Text>
          <TextInput
            accessibilityLabel="Search contacts"
            placeholder="Search contacts"
            placeholderTextColor="#9aa49f"
            value={query}
            onChangeText={setQuery}
            style={styles.searchInput}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} accessibilityLabel="Clear search">
              <Text style={styles.clearSearch}>×</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.filterRow}>
          <TouchableOpacity
            onPress={() => setFavoritesOnly(false)}
            style={[styles.filterChip, !favoritesOnly && styles.filterChipActive]}
          >
            <Text style={[styles.filterText, !favoritesOnly && styles.filterTextActive]}>All people</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setFavoritesOnly(true)}
            style={[styles.filterChip, favoritesOnly && styles.filterChipActive]}
          >
            <Text style={[styles.filterText, favoritesOnly && styles.filterTextActive]}>♥ Favourites</Text>
          </TouchableOpacity>
          <Text style={styles.contactCount}>{filteredContacts.length} contacts</Text>
        </View>
        <ScrollView contentContainerStyle={styles.contactList} showsVerticalScrollIndicator={false}>
          {filteredContacts.map((contact, index) => {
            const ring = tracks.find((track) => track.id === contactRings[contact.id]);
            return (
              <TouchableOpacity
                key={contact.id}
                accessibilityRole="button"
                onPress={() => {
                  setSelectedContactId(contact.id);
                  setMessage('');
                }}
                style={[styles.contactRow, index === filteredContacts.length - 1 && styles.lastContactRow]}
              >
                <View style={[styles.avatar, { backgroundColor: contact.color }]}>
                  <Text style={styles.avatarText}>{contact.initials}</Text>
                  {contact.favorite && <View style={styles.favoriteDot}><Text style={styles.favoriteHeart}>♥</Text></View>}
                </View>
                <View style={styles.contactInfo}>
                  <Text style={styles.contactName}>{contact.name}</Text>
                  <Text style={styles.contactSubtitle}>{contact.subtitle}</Text>
                  <Text style={styles.contactRing}>
                    {ring ? `♫  ${ring.title}` : '○  Standard ring'}
                  </Text>
                </View>
                <Text style={styles.rowChevron}>›</Text>
              </TouchableOpacity>
            );
          })}
          {filteredContacts.length === 0 && (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>No contacts found</Text>
              <Text style={styles.emptyCopy}>Try another name or switch back to all people.</Text>
            </View>
          )}
        </ScrollView>
      </>
    );
  }

  function renderContactDetails() {
    const ringTrack = tracks.find((track) => track.id === contactRings[selectedContact.id]);
    return (
      <View style={styles.detailScreen}>
        <View style={styles.detailTopBar}>
          <TouchableOpacity onPress={() => setSelectedContactId(null)} style={styles.backButton}>
            <Text style={styles.backGlyph}>‹</Text>
            <Text style={styles.backLabel}>Contacts</Text>
          </TouchableOpacity>
          <Text style={styles.detailTopLabel}>CONTACT</Text>
          <View style={{ width: 76 }} />
        </View>
        <View style={styles.detailIdentity}>
          <View style={[styles.detailAvatar, { backgroundColor: selectedContact.color }]}>
            <Text style={styles.detailAvatarText}>{selectedContact.initials}</Text>
          </View>
          <Text style={styles.detailName}>{selectedContact.name}</Text>
          <Text style={styles.detailPhone}>{selectedContact.subtitle}</Text>
          <View style={styles.onlineTag}><View style={styles.onlineDot} /><Text style={styles.onlineText}>TuneMe contact</Text></View>
        </View>
        <View style={styles.callActions}>
          <ActionButton
            label="Standard call"
            icon="☎"
            variant="secondary"
            onPress={() => startCall('standard')}
          />
          <ActionButton
            label="Music ring"
            icon="♫"
            onPress={() => setIsCallTrackPickerOpen(true)}
          />
        </View>
        <View style={styles.ringCard}>
          <View style={styles.ringCardTop}>
            <View>
              <Text style={styles.sectionEyebrow}>THEIR MUSIC RING</Text>
              <Text style={styles.ringCardTitle}>{ringTrack?.title ?? 'Choose a song or sound'}</Text>
              <Text style={styles.ringCardSubtitle}>
                {ringTrack ? `${ringTrack.artist} · ${ringTrack.group}` : 'Make this contact’s incoming ring personal.'}
              </Text>
            </View>
            <View style={styles.ringNoteCircle}><Text style={styles.ringNote}>♫</Text></View>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => {
              setTab('music');
              setLibraryType('Songs');
              setLibraryGroup('All');
            }}
            style={styles.chooseTuneButton}
          >
            <Text style={styles.chooseTuneText}>{ringTrack ? 'Change their ring tune' : 'Choose a ring tune'}  →</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.noticeCard}>
          <Text style={styles.noticeIcon}>i</Text>
          <Text style={styles.noticeText}>Music rings work for calls between TuneMe users. They do not change a normal mobile call ringtone.</Text>
        </View>
      </View>
    );
  }

  function renderMusicLibrary() {
    const groups = libraryType === 'Songs'
      ? ['All', 'Recorded artists', 'Independent artists']
      : ['All', 'Archived sounds'];
    return (
      <>
        <View style={styles.topBar}>
          <View>
            <Text style={styles.brand}>tuneme<Text style={styles.brandDot}>.</Text></Text>
            <Text style={styles.topCaption}>FIND YOUR NEXT RING</Text>
          </View>
          <View style={styles.libraryCountBadge}><Text style={styles.libraryCountText}>LIBRARY</Text></View>
        </View>
        <View style={styles.pageHeadingRow}>
          <View>
            <Text style={styles.pageTitle}>Music & sounds</Text>
            <Text style={styles.pageSubtitle}>
              {selectedContact ? `Choosing a ring for ${selectedContact.name}` : 'Find a sound for someone you love.'}
            </Text>
          </View>
        </View>
        <View style={styles.typeSwitch}>
          {['Songs', 'Sounds'].map((type) => (
            <TouchableOpacity
              key={type}
              onPress={() => {
                setLibraryType(type);
                setLibraryGroup('All');
              }}
              style={[styles.typeOption, libraryType === type && styles.typeOptionActive]}
            >
              <Text style={[styles.typeOptionText, libraryType === type && styles.typeOptionTextActive]}>
                {type === 'Songs' ? '♫  Songs' : '◖  Sounds'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.searchBox}>
          <Text style={styles.searchGlyph}>⌕</Text>
          <TextInput
            accessibilityLabel="Search music"
            placeholder="Search songs, artists, sounds"
            placeholderTextColor="#9aa49f"
            value={librarySearch}
            onChangeText={setLibrarySearch}
            style={styles.searchInput}
          />
          {librarySearch.length > 0 && (
            <TouchableOpacity onPress={() => setLibrarySearch('')} accessibilityLabel="Clear music search">
              <Text style={styles.clearSearch}>×</Text>
            </TouchableOpacity>
          )}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.groupScroll}
        >
          {groups.map((group) => (
            <TouchableOpacity
              key={group}
              onPress={() => setLibraryGroup(group)}
              style={[styles.groupChip, libraryGroup === group && styles.groupChipActive]}
            >
              <Text style={[styles.groupChipText, libraryGroup === group && styles.groupChipTextActive]}>
                {group}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <View style={styles.libraryIntro}>
          <Text style={styles.libraryIntroTitle}>
            {libraryType === 'Songs' ? 'A little soundtrack for their day' : 'Sounds that make them smile'}
          </Text>
          <Text style={styles.libraryIntroCopy}>
            {libraryType === 'Songs'
              ? 'Browse established favourites and discover independent artists.'
              : 'Classic archived tones, with more sounds on the way.'}
          </Text>
        </View>
        <ScrollView contentContainerStyle={styles.trackList} showsVerticalScrollIndicator={false}>
          {visibleTracks.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              selected={Boolean(selectedContact && contactRings[selectedContact.id] === track.id)}
              inActiveSlots={activeTrackIds.includes(track.id)}
              canLink={Boolean(selectedContact)}
              onPreview={() => showMessage(`Preview for “${track.title}” is not connected in this prototype.`)}
              onSelect={() => linkTrack(track)}
              onToggleSlot={() => toggleActiveTrack(track)}
            />
          ))}
          {libraryType === 'Sounds' && (
            <TouchableOpacity
              onPress={() => setTab('studio')}
              style={styles.studioPromo}
            >
              <View style={styles.studioPromoIcon}><Text style={styles.studioPromoGlyph}>✳</Text></View>
              <View style={styles.studioPromoInfo}>
                <Text style={styles.studioPromoTitle}>Make your own ringtone</Text>
                <Text style={styles.studioPromoCopy}>Mix samples into a sound that’s yours.</Text>
              </View>
              <Text style={styles.rowChevron}>›</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </>
    );
  }

  function renderActiveTracks() {
    return (
      <>
        <View style={styles.topBar}>
          <View>
            <Text style={styles.brand}>tuneme<Text style={styles.brandDot}>.</Text></Text>
            <Text style={styles.topCaption}>YOUR QUICK-PICK RING TUNES</Text>
          </View>
          <View style={styles.libraryCountBadge}>
            <Text style={styles.libraryCountText}>{activeTracks.length}/4 SLOTS</Text>
          </View>
        </View>
        <View style={styles.pageHeadingRow}>
          <View>
            <Text style={styles.pageTitle}>Active tracks</Text>
            <Text style={styles.pageSubtitle}>Pin up to four tracks to pick quickly when calling.</Text>
          </View>
        </View>
        <View style={styles.activeSlotsGrid}>
          {[0, 1, 2, 3].map((slotIndex) => {
            const track = activeTracks[slotIndex];
            return (
              <View key={`slot-${slotIndex}`} style={[styles.activeSlot, track && styles.activeSlotFilled]}>
                <View style={[styles.activeSlotArt, track && { backgroundColor: track.color }]}>
                  <Text style={[styles.activeSlotGlyph, track && styles.activeSlotGlyphFilled]}>
                    {track ? '♫' : String(slotIndex + 1).padStart(2, '0')}
                  </Text>
                </View>
                <View style={styles.activeSlotInfo}>
                  <Text numberOfLines={1} style={styles.activeSlotTitle}>{track?.title ?? 'Empty slot'}</Text>
                  <Text numberOfLines={1} style={styles.activeSlotArtist}>
                    {track?.artist ?? 'Add from the catalogue'}
                  </Text>
                </View>
                {track ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${track.title} from active slot`}
                    onPress={() => toggleActiveTrack(track)}
                    style={styles.removeSlotButton}
                  >
                    <Text style={styles.removeSlotText}>×</Text>
                  </TouchableOpacity>
                ) : (
                  <Text style={styles.emptySlotMark}>＋</Text>
                )}
              </View>
            );
          })}
        </View>
        <View style={styles.activeLibraryHeading}>
          <Text style={styles.activeLibraryTitle}>Find a track</Text>
          <Text style={styles.activeLibraryCopy}>Search songs, artists, or archived sounds.</Text>
        </View>
        <View style={styles.searchBox}>
          <Text style={styles.searchGlyph}>⌕</Text>
          <TextInput
            accessibilityLabel="Search tracks to add to active slots"
            placeholder="Search songs, artists, sounds"
            placeholderTextColor="#9aa49f"
            value={activeSearch}
            onChangeText={setActiveSearch}
            style={styles.searchInput}
          />
          {activeSearch.length > 0 && (
            <TouchableOpacity onPress={() => setActiveSearch('')} accessibilityLabel="Clear active track search">
              <Text style={styles.clearSearch}>×</Text>
            </TouchableOpacity>
          )}
        </View>
        <ScrollView contentContainerStyle={styles.trackList} showsVerticalScrollIndicator={false}>
          {searchableTracks.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              selected={Boolean(selectedContact && contactRings[selectedContact.id] === track.id)}
              inActiveSlots={activeTrackIds.includes(track.id)}
              canLink={Boolean(selectedContact)}
              onPreview={() => showMessage(`Preview for “${track.title}” is not connected in this prototype.`)}
              onSelect={() => linkTrack(track)}
              onToggleSlot={() => toggleActiveTrack(track)}
            />
          ))}
          {searchableTracks.length === 0 && (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>No matching tracks</Text>
              <Text style={styles.emptyCopy}>Try another song or artist name.</Text>
            </View>
          )}
        </ScrollView>
      </>
    );
  }

  function renderStudio() {
    return (
      <>
        <View style={styles.topBar}>
          <View>
            <Text style={styles.brand}>tuneme<Text style={styles.brandDot}>.</Text></Text>
            <Text style={styles.topCaption}>MAKE A SOUND THAT STICKS</Text>
          </View>
          <View style={styles.studioBadge}><Text style={styles.studioBadgeText}>STUDIO</Text></View>
        </View>
        <ScrollView contentContainerStyle={styles.studioContent} showsVerticalScrollIndicator={false}>
          <Text style={styles.pageTitle}>Ringtone studio</Text>
          <Text style={styles.pageSubtitle}>Layer a few sounds. Make something unmistakably yours.</Text>
          <View style={styles.mixerCard}>
            <View style={styles.mixerHeader}>
              <View>
                <Text style={styles.sectionEyebrow}>YOUR MIX</Text>
                <Text style={styles.mixerTitle}>{composition.length ? `${composition.length} layers` : 'Start with a sound'}</Text>
              </View>
              <TouchableOpacity onPress={() => setComposition([])} style={styles.clearMixButton}>
                <Text style={styles.clearMixText}>Clear</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.waveform}>
              {Array.from({ length: 28 }, (_, index) => {
                const active = composition.length > 0 && index % 4 < composition.length;
                const height = 12 + ((index * 17 + 23) % 40);
                return <View key={index} style={[styles.waveBar, { height, backgroundColor: active ? green : '#dfe6e1' }]} />;
              })}
            </View>
            <View style={styles.mixerFooter}>
              <Text style={styles.mixerFooterText}>0:00</Text>
              <Text style={styles.mixerFooterText}>Up to 15 seconds</Text>
            </View>
          </View>
          <Text style={styles.sampleHeading}>SAMPLE LIBRARY</Text>
          <Text style={styles.sampleSubheading}>Tap to add or remove a layer</Text>
          <View style={styles.sampleGrid}>
            {sampleOptions.map((sample) => {
              const active = composition.includes(sample.id);
              return (
                <TouchableOpacity
                  key={sample.id}
                  onPress={() => toggleSample(sample.id)}
                  style={[styles.sampleTile, active && styles.sampleTileSelected]}
                >
                  <View style={[styles.sampleIconBox, { backgroundColor: `${sample.color}22` }]}>
                    <Text style={[styles.sampleGlyph, { color: sample.color }]}>{sample.icon}</Text>
                  </View>
                  <Text style={styles.sampleLabel}>{sample.label}</Text>
                  <Text style={[styles.sampleAdd, active && styles.sampleAdded]}>{active ? 'Added ✓' : '+ Add'}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TextInput
            accessibilityLabel="Ringtone name"
            value={ringtoneName}
            onChangeText={setRingtoneName}
            placeholder="Name your ringtone"
            placeholderTextColor="#9aa49f"
            style={styles.nameInput}
          />
          <TouchableOpacity onPress={saveRingtone} style={styles.buildButton}>
            <Text style={styles.buildButtonText}>✳  Build my ringtone</Text>
          </TouchableOpacity>
          <Text style={styles.studioFootnote}>This edition saves mix arrangements locally. Audio playback, rendering, exporting, publishing, and artist rewards require the production audio services.</Text>
          {savedRingtone ? <Text style={styles.savedLabel}>Saved: {savedRingtone}</Text> : null}
          {savedMixes.length > 0 && (
            <View style={styles.savedMixes}>
              <Text style={styles.savedMixesTitle}>Saved on this device</Text>
              {savedMixes.slice(0, 4).map((mix) => (
                <TouchableOpacity
                  key={mix.id}
                  onPress={() => {
                    setComposition(mix.sampleIds);
                    setRingtoneName(mix.name);
                    showMessage(`“${mix.name}” loaded into the mixer.`);
                  }}
                  style={styles.savedMixRow}
                >
                  <View style={styles.savedMixIcon}><Text style={styles.savedMixGlyph}>♫</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.savedMixName}>{mix.name}</Text>
                    <Text style={styles.savedMixCopy}>{mix.sampleIds.length} sample layers</Text>
                  </View>
                  <Text style={styles.rowChevron}>›</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      </>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.app}>
        <View style={styles.screen}>
          {selectedContact && tab === 'contacts'
            ? renderContactDetails()
            : tab === 'contacts'
              ? renderContactList()
              : tab === 'active'
                ? renderActiveTracks()
              : tab === 'music'
                ? renderMusicLibrary()
                : renderStudio()}
        </View>
        <Modal
          visible={isCallTrackPickerOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setIsCallTrackPickerOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.pickerHeading}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>Choose a call track</Text>
                  <Text style={styles.modalCopy}>
                    {selectedContact ? `Pick a tune for your call to ${selectedContact.name}.` : 'Pick a tune for your call.'}
                  </Text>
                </View>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Close track picker"
                  onPress={() => setIsCallTrackPickerOpen(false)}
                  style={styles.pickerCloseButton}
                >
                  <Text style={styles.pickerCloseText}>×</Text>
                </TouchableOpacity>
              </View>
              {selectedContact && contactRings[selectedContact.id] && (
                <TouchableOpacity
                  onPress={() => {
                    startCall('music', contactRings[selectedContact.id]);
                    setIsCallTrackPickerOpen(false);
                  }}
                  style={styles.linkedTrackOption}
                >
                  <View style={styles.ringNoteCircle}><Text style={styles.ringNote}>♥</Text></View>
                  <View style={{ flex: 1, marginLeft: 11 }}>
                    <Text style={styles.linkedOptionEyebrow}>LINKED TO {selectedContact.name.toUpperCase()}</Text>
                    <Text style={styles.linkedOptionTitle}>
                      {tracks.find((track) => track.id === contactRings[selectedContact.id])?.title}
                    </Text>
                  </View>
                  <Text style={styles.rowChevron}>›</Text>
                </TouchableOpacity>
              )}
              <View style={styles.pickerSectionHeader}>
                <Text style={styles.pickerSectionTitle}>YOUR ACTIVE SLOTS</Text>
                <TouchableOpacity
                  onPress={() => {
                    setIsCallTrackPickerOpen(false);
                    setTab('active');
                    setSelectedContactId(null);
                  }}
                >
                  <Text style={styles.pickerManageLink}>Manage</Text>
                </TouchableOpacity>
              </View>
              {activeTracks.length > 0 ? activeTracks.map((track) => (
                <TouchableOpacity
                  key={track.id}
                  onPress={() => {
                    startCall('music', track.id);
                    setIsCallTrackPickerOpen(false);
                  }}
                  style={styles.callTrackOption}
                >
                  <View style={[styles.albumArt, { backgroundColor: track.color }]}>
                    <Text style={styles.albumGlyph}>♫</Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: 11 }}>
                    <Text style={styles.trackTitle}>{track.title}</Text>
                    <Text style={styles.trackArtist}>{track.artist}</Text>
                  </View>
                  <Text style={styles.callTrackUse}>Use track →</Text>
                </TouchableOpacity>
              )) : (
                <View style={styles.emptySlotsNotice}>
                  <Text style={styles.emptySlotsTitle}>No active tracks yet</Text>
                  <Text style={styles.emptySlotsCopy}>Add tracks to your four quick-pick slots to use them for any call.</Text>
                  <TouchableOpacity
                    onPress={() => {
                      setIsCallTrackPickerOpen(false);
                      setTab('active');
                      setSelectedContactId(null);
                    }}
                  >
                    <Text style={styles.pickerManageLink}>Find tracks for your slots →</Text>
                  </TouchableOpacity>
                </View>
              )}
              <TouchableOpacity onPress={() => setIsCallTrackPickerOpen(false)} style={styles.modalCancelButton}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
        <Modal
          visible={isAddContactOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setIsAddContactOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Add a contact</Text>
              <Text style={styles.modalCopy}>Create a local contact for this device.</Text>
              <TextInput
                value={newContactName}
                onChangeText={setNewContactName}
                placeholder="Name"
                placeholderTextColor="#9aa49f"
                style={styles.modalInput}
              />
              <TextInput
                value={newContactNumber}
                onChangeText={setNewContactNumber}
                placeholder="Phone number"
                placeholderTextColor="#9aa49f"
                keyboardType="phone-pad"
                style={styles.modalInput}
              />
              <TouchableOpacity onPress={addContact} style={styles.modalPrimaryButton}>
                <Text style={styles.modalPrimaryText}>Add contact</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setIsAddContactOpen(false);
                  syncDeviceContacts();
                }}
                style={styles.modalSecondaryButton}
              >
                <Text style={styles.modalSecondaryText}>Import from my phone</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setIsAddContactOpen(false)} style={styles.modalCancelButton}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
        <Modal
          visible={isProfileOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setIsProfileOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.profileModalHeader}>
                <View style={styles.profileModalAvatar}><Text style={styles.profileModalAvatarText}>TM</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>TuneMe</Text>
                  <Text style={styles.modalCopy}>Personal ring catalogue</Text>
                </View>
              </View>
              <TouchableOpacity onPress={syncDeviceContacts} style={styles.settingsRow}>
                <View>
                  <Text style={styles.settingsTitle}>Phone contacts</Text>
                  <Text style={styles.settingsCopy}>Import contacts with permission</Text>
                </View>
                <Text style={styles.rowChevron}>›</Text>
              </TouchableOpacity>
              <View style={styles.settingsRow}>
                <View>
                  <Text style={styles.settingsTitle}>Saved mixes</Text>
                  <Text style={styles.settingsCopy}>{savedMixes.length} ring mixes stored</Text>
                </View>
              </View>
              <View style={styles.settingsRow}>
                <View>
                  <Text style={styles.settingsTitle}>Calling</Text>
                  <Text style={styles.settingsCopy}>App-to-app calling service not connected</Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => setIsProfileOpen(false)} style={styles.modalPrimaryButton}>
                <Text style={styles.modalPrimaryText}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
        {message ? (
          <TouchableOpacity onPress={() => setMessage('')} style={styles.messageBanner}>
            <Text style={styles.messageText}>{message}</Text>
            <Text style={styles.messageClose}>×</Text>
          </TouchableOpacity>
        ) : null}
        <View style={styles.bottomBar}>
          {[
            { id: 'contacts', label: 'Contacts', icon: '◉' },
            { id: 'active', label: 'Active', icon: '★' },
            { id: 'music', label: 'Music', icon: '♫' },
            { id: 'studio', label: 'Studio', icon: '✳' },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setTab(item.id);
                  setSelectedContactId(null);
                  setMessage('');
                }}
                style={styles.bottomTab}
              >
                <Text style={[styles.bottomIcon, active && styles.bottomIconActive]}>{item.icon}</Text>
                <Text style={[styles.bottomLabel, active && styles.bottomLabelActive]}>{item.label}</Text>
                {active && <View style={styles.bottomActiveDot} />}
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f7f8f5' },
  app: { flex: 1, maxWidth: 620, width: '100%', alignSelf: 'center', backgroundColor: '#f7f8f5' },
  screen: { flex: 1 },
  topBar: { height: 72, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { color: ink, fontSize: 24, fontWeight: '900', letterSpacing: -1.2 },
  brandDot: { color: green },
  topCaption: { marginTop: 1, color: muted, fontSize: 9, letterSpacing: 1.65, fontWeight: '700' },
  profileButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#dcebe1', alignItems: 'center', justifyContent: 'center' },
  profileGlyph: { color: green, fontSize: 14, fontWeight: '800' },
  pageHeadingRow: { minHeight: 76, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pageTitle: { color: ink, fontSize: 27, fontWeight: '800', letterSpacing: -0.8 },
  pageSubtitle: { color: muted, fontSize: 13, marginTop: 5, lineHeight: 19 },
  addContactButton: { width: 40, height: 40, borderRadius: 14, backgroundColor: '#e3efe7', alignItems: 'center', justifyContent: 'center' },
  addContactGlyph: { color: green, fontSize: 23, lineHeight: 26 },
  searchBox: { height: 48, marginHorizontal: 22, marginTop: 7, borderRadius: 14, backgroundColor: '#edf0ec', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
  searchGlyph: { color: muted, fontSize: 24, transform: [{ rotate: '-20deg' }], marginRight: 8 },
  searchInput: { flex: 1, color: ink, fontSize: 14, paddingVertical: 0 },
  clearSearch: { color: muted, fontSize: 22, paddingLeft: 10 },
  filterRow: { paddingHorizontal: 23, height: 60, flexDirection: 'row', alignItems: 'center', gap: 8 },
  filterChip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 20, backgroundColor: '#edf0ec' },
  filterChipActive: { backgroundColor: ink },
  filterText: { color: '#69756e', fontSize: 11, fontWeight: '700' },
  filterTextActive: { color: '#fff' },
  contactCount: { color: '#8b9690', fontSize: 11, marginLeft: 'auto' },
  contactList: { paddingHorizontal: 23, paddingBottom: 20 },
  contactRow: { minHeight: 84, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#e9ede8' },
  lastContactRow: { borderBottomWidth: 0 },
  avatar: { width: 49, height: 49, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginRight: 13 },
  avatarText: { color: '#36433d', fontSize: 15, fontWeight: '800' },
  favoriteDot: { position: 'absolute', right: -3, bottom: -3, width: 17, height: 17, borderRadius: 9, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  favoriteHeart: { color: '#df8174', fontSize: 10 },
  contactInfo: { flex: 1, paddingVertical: 12 },
  contactName: { color: ink, fontSize: 15, fontWeight: '700' },
  contactSubtitle: { color: muted, fontSize: 11, marginTop: 4 },
  contactRing: { color: green, fontSize: 10, fontWeight: '600', marginTop: 5 },
  rowChevron: { color: '#99a49d', fontSize: 26, paddingHorizontal: 4 },
  emptyState: { alignItems: 'center', paddingVertical: 44 },
  emptyTitle: { color: ink, fontSize: 16, fontWeight: '700' },
  emptyCopy: { color: muted, fontSize: 12, marginTop: 7 },
  detailScreen: { flex: 1, paddingHorizontal: 22 },
  detailTopBar: { height: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 90, flexDirection: 'row', alignItems: 'center' },
  backGlyph: { color: green, fontSize: 31, marginRight: 3, lineHeight: 32 },
  backLabel: { color: green, fontSize: 12, fontWeight: '700' },
  detailTopLabel: { color: muted, fontSize: 9, letterSpacing: 1.5, fontWeight: '700' },
  detailIdentity: { alignItems: 'center', paddingTop: 23, paddingBottom: 28 },
  detailAvatar: { width: 86, height: 86, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  detailAvatarText: { color: '#36433d', fontSize: 25, fontWeight: '800' },
  detailName: { color: ink, fontSize: 25, letterSpacing: -0.5, fontWeight: '800', marginTop: 14 },
  detailPhone: { color: muted, fontSize: 12, marginTop: 5 },
  onlineTag: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#e4f0e7', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 15, marginTop: 12 },
  onlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: green, marginRight: 6 },
  onlineText: { color: green, fontSize: 10, fontWeight: '700' },
  callActions: { flexDirection: 'row', gap: 10, marginBottom: 25 },
  actionButton: { flex: 1, height: 55, borderRadius: 15, backgroundColor: green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryButton: { backgroundColor: '#e9eeea' },
  actionIcon: { color: '#fff', fontSize: 17 },
  actionText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  secondaryText: { color: ink },
  ringCard: { padding: 18, borderRadius: 19, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e9ede8' },
  ringCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionEyebrow: { color: muted, fontSize: 9, letterSpacing: 1.1, fontWeight: '800' },
  ringCardTitle: { color: ink, fontSize: 16, fontWeight: '800', marginTop: 7 },
  ringCardSubtitle: { color: muted, fontSize: 11, marginTop: 4 },
  ringNoteCircle: { width: 42, height: 42, borderRadius: 15, backgroundColor: '#e8f1e9', alignItems: 'center', justifyContent: 'center' },
  ringNote: { color: green, fontSize: 21 },
  chooseTuneButton: { marginTop: 19, borderTopWidth: 1, borderTopColor: '#edf0ed', paddingTop: 14 },
  chooseTuneText: { color: green, fontSize: 12, fontWeight: '800' },
  noticeCard: { marginTop: 14, borderRadius: 13, backgroundColor: '#eff2ee', padding: 13, flexDirection: 'row', alignItems: 'flex-start' },
  noticeIcon: { width: 17, height: 17, borderRadius: 9, overflow: 'hidden', textAlign: 'center', color: '#fff', backgroundColor: '#88968d', fontSize: 11, fontWeight: '700', marginRight: 9 },
  noticeText: { flex: 1, color: '#65736a', fontSize: 10, lineHeight: 15 },
  libraryCountBadge: { backgroundColor: '#e5eee7', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 11 },
  libraryCountText: { color: green, fontSize: 9, letterSpacing: 1, fontWeight: '800' },
  typeSwitch: { marginHorizontal: 22, height: 48, padding: 4, flexDirection: 'row', borderRadius: 14, backgroundColor: '#e9ede8' },
  typeOption: { flex: 1, justifyContent: 'center', alignItems: 'center', borderRadius: 11 },
  typeOptionActive: { backgroundColor: '#fff', shadowColor: '#203128', shadowOpacity: 0.06, shadowRadius: 5, elevation: 1 },
  typeOptionText: { color: '#77837b', fontSize: 12, fontWeight: '700' },
  typeOptionTextActive: { color: ink },
  groupScroll: { paddingHorizontal: 22, paddingVertical: 14, gap: 8 },
  groupChip: { borderWidth: 1, borderColor: '#e3e8e3', paddingHorizontal: 13, paddingVertical: 7, borderRadius: 17, backgroundColor: '#fff' },
  groupChipActive: { borderColor: ink, backgroundColor: ink },
  groupChipText: { color: '#69756e', fontSize: 10, fontWeight: '700' },
  groupChipTextActive: { color: '#fff' },
  libraryIntro: { paddingHorizontal: 23, paddingTop: 2, paddingBottom: 10 },
  libraryIntroTitle: { color: ink, fontSize: 15, fontWeight: '800' },
  libraryIntroCopy: { color: muted, fontSize: 11, marginTop: 4 },
  trackList: { paddingHorizontal: 22, paddingBottom: 16 },
  trackRow: { minHeight: 77, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#e9ede8' },
  albumArt: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  albumGlyph: { color: '#fff', fontSize: 23, fontWeight: '700' },
  trackInfo: { flex: 1, paddingHorizontal: 11, paddingVertical: 12 },
  trackTitle: { color: ink, fontSize: 13, fontWeight: '700' },
  trackArtist: { color: muted, fontSize: 10, marginTop: 5 },
  addTrackButton: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 12, backgroundColor: '#e8f0e9' },
  addTrackButtonSelected: { backgroundColor: green },
  addTrackText: { color: green, fontSize: 9, fontWeight: '800' },
  addTrackTextSelected: { color: '#fff' },
  slotButton: { width: 30, height: 30, borderRadius: 11, backgroundColor: '#f0f2ef', alignItems: 'center', justifyContent: 'center', marginLeft: 6 },
  slotButtonActive: { backgroundColor: '#f8edcf' },
  slotButtonText: { color: '#79847d', fontSize: 17, fontWeight: '800' },
  slotButtonTextActive: { color: '#ac7e16' },
  activeSlotsGrid: { paddingHorizontal: 22, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginBottom: 14 },
  activeSlot: { width: '48.5%', minHeight: 66, flexDirection: 'row', alignItems: 'center', padding: 9, borderRadius: 14, backgroundColor: '#eff2ee', borderWidth: 1, borderColor: '#e6eae5' },
  activeSlotFilled: { backgroundColor: '#fff', borderColor: '#dce8dd' },
  activeSlotArt: { width: 37, height: 37, borderRadius: 12, backgroundColor: '#e1e7e2', alignItems: 'center', justifyContent: 'center' },
  activeSlotGlyph: { color: '#8d9991', fontSize: 10, fontWeight: '800' },
  activeSlotGlyphFilled: { color: '#fff', fontSize: 17 },
  activeSlotInfo: { flex: 1, minWidth: 0, marginLeft: 8 },
  activeSlotTitle: { color: ink, fontSize: 10, fontWeight: '800' },
  activeSlotArtist: { color: muted, fontSize: 9, marginTop: 4 },
  removeSlotButton: { width: 22, height: 22, borderRadius: 8, backgroundColor: '#f5eeee', alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  removeSlotText: { color: '#a65e55', fontSize: 17, lineHeight: 19 },
  emptySlotMark: { color: '#98a39c', fontSize: 16, paddingHorizontal: 4 },
  activeLibraryHeading: { paddingHorizontal: 23, paddingTop: 3, paddingBottom: 8 },
  activeLibraryTitle: { color: ink, fontSize: 14, fontWeight: '800' },
  activeLibraryCopy: { color: muted, fontSize: 10, marginTop: 4 },
  pickerHeading: { flexDirection: 'row', alignItems: 'center' },
  pickerCloseButton: { width: 32, height: 32, borderRadius: 11, backgroundColor: '#eff2ee', alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  pickerCloseText: { color: muted, fontSize: 22, lineHeight: 25 },
  linkedTrackOption: { minHeight: 66, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', borderRadius: 14, backgroundColor: '#edf4ee', marginBottom: 15 },
  linkedOptionEyebrow: { color: green, fontSize: 8, fontWeight: '800', letterSpacing: 0.6 },
  linkedOptionTitle: { color: ink, fontSize: 12, fontWeight: '800', marginTop: 5 },
  pickerSectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
  pickerSectionTitle: { color: muted, fontSize: 9, letterSpacing: 1, fontWeight: '800' },
  pickerManageLink: { color: green, fontSize: 10, fontWeight: '800' },
  callTrackOption: { minHeight: 62, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#edf0ed' },
  callTrackUse: { color: green, fontSize: 9, fontWeight: '800' },
  emptySlotsNotice: { alignItems: 'center', paddingHorizontal: 20, paddingVertical: 18, borderRadius: 15, backgroundColor: '#f2f4f1', marginTop: 8 },
  emptySlotsTitle: { color: ink, fontSize: 12, fontWeight: '800' },
  emptySlotsCopy: { color: muted, fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 5, marginBottom: 10 },
  studioPromo: { minHeight: 76, flexDirection: 'row', alignItems: 'center', marginTop: 15, paddingHorizontal: 13, borderRadius: 16, backgroundColor: '#e9eee8' },
  studioPromoIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#d6e5d8', marginRight: 11 },
  studioPromoGlyph: { color: green, fontSize: 19 },
  studioPromoInfo: { flex: 1 },
  studioPromoTitle: { color: ink, fontSize: 12, fontWeight: '800' },
  studioPromoCopy: { color: muted, fontSize: 10, marginTop: 4 },
  studioBadge: { backgroundColor: '#f0e9f4', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  studioBadgeText: { color: '#795c8d', fontSize: 9, letterSpacing: 1, fontWeight: '800' },
  studioContent: { paddingHorizontal: 23, paddingTop: 16, paddingBottom: 24 },
  mixerCard: { borderRadius: 19, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8ede8', padding: 17, marginTop: 20 },
  mixerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mixerTitle: { color: ink, fontSize: 15, fontWeight: '800', marginTop: 5 },
  clearMixButton: { paddingHorizontal: 10, paddingVertical: 6 },
  clearMixText: { color: muted, fontSize: 11, fontWeight: '700' },
  waveform: { height: 76, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 11 },
  waveBar: { width: 5, borderRadius: 3 },
  mixerFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  mixerFooterText: { color: muted, fontSize: 9 },
  sampleHeading: { color: ink, fontSize: 11, letterSpacing: 1, fontWeight: '800', marginTop: 24 },
  sampleSubheading: { color: muted, fontSize: 10, marginTop: 5, marginBottom: 12 },
  sampleGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9 },
  sampleTile: { width: '31.5%', minHeight: 111, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8ede8', borderRadius: 15, padding: 10 },
  sampleTileSelected: { borderColor: green, backgroundColor: '#f3f8f3' },
  sampleIconBox: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  sampleGlyph: { fontSize: 18, fontWeight: '700' },
  sampleLabel: { color: ink, fontSize: 10, fontWeight: '700', marginTop: 10 },
  sampleAdd: { color: muted, fontSize: 9, marginTop: 5, fontWeight: '600' },
  sampleAdded: { color: green },
  nameInput: { height: 47, borderRadius: 13, backgroundColor: '#edf0ec', paddingHorizontal: 14, color: ink, fontSize: 12, marginTop: 18 },
  buildButton: { height: 49, borderRadius: 14, backgroundColor: green, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  buildButtonText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  studioFootnote: { color: '#89948d', textAlign: 'center', fontSize: 9, lineHeight: 14, marginTop: 12 },
  savedLabel: { color: green, fontSize: 11, fontWeight: '700', textAlign: 'center', marginTop: 10 },
  savedMixes: { marginTop: 17 },
  savedMixesTitle: { color: ink, fontSize: 11, fontWeight: '800', marginBottom: 7, letterSpacing: 0.6 },
  savedMixRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#e4e9e4' },
  savedMixIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#e2eee5', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  savedMixGlyph: { color: green, fontSize: 16 },
  savedMixName: { color: ink, fontSize: 12, fontWeight: '700' },
  savedMixCopy: { color: muted, fontSize: 9, marginTop: 4 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(18,28,23,0.48)', justifyContent: 'flex-end', padding: 14 },
  modalCard: { backgroundColor: '#fff', borderRadius: 24, padding: 20, paddingBottom: 16 },
  modalTitle: { color: ink, fontSize: 20, fontWeight: '800' },
  modalCopy: { color: muted, fontSize: 11, lineHeight: 16, marginTop: 5, marginBottom: 14 },
  modalInput: { height: 48, borderRadius: 13, backgroundColor: '#edf0ec', color: ink, paddingHorizontal: 14, marginTop: 8, fontSize: 13 },
  modalPrimaryButton: { height: 49, borderRadius: 14, backgroundColor: green, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  modalPrimaryText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  modalSecondaryButton: { height: 46, borderRadius: 14, backgroundColor: '#edf2ee', alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  modalSecondaryText: { color: green, fontSize: 12, fontWeight: '800' },
  modalCancelButton: { height: 40, alignItems: 'center', justifyContent: 'center', marginTop: 3 },
  modalCancelText: { color: muted, fontSize: 11, fontWeight: '700' },
  profileModalHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  profileModalAvatar: { width: 48, height: 48, borderRadius: 17, backgroundColor: '#dcebe1', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  profileModalAvatarText: { color: green, fontSize: 13, fontWeight: '800' },
  settingsRow: { minHeight: 58, borderBottomWidth: 1, borderBottomColor: '#edf0ed', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  settingsTitle: { color: ink, fontSize: 12, fontWeight: '700' },
  settingsCopy: { color: muted, fontSize: 10, marginTop: 4 },
  messageBanner: { minHeight: 43, marginHorizontal: 16, marginBottom: 7, borderRadius: 12, backgroundColor: '#23372c', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13 },
  messageText: { flex: 1, color: '#fff', fontSize: 10, lineHeight: 15 },
  messageClose: { color: '#d5e0d9', fontSize: 20, paddingLeft: 10 },
  bottomBar: { height: 69, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e8ede8', flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', paddingHorizontal: 12 },
  bottomTab: { minWidth: 72, height: 61, alignItems: 'center', justifyContent: 'center' },
  bottomIcon: { color: '#99a49d', fontSize: 18 },
  bottomIconActive: { color: green },
  bottomLabel: { color: '#89948d', fontSize: 9, fontWeight: '600', marginTop: 3 },
  bottomLabelActive: { color: green, fontWeight: '800' },
  bottomActiveDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: green, position: 'absolute', bottom: 1 },
});
