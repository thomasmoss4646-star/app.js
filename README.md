# app.js
import React, { useState, useEffect } from 'react';
import {
  StyleSheet, Text, View, TextInput, TouchableOpacity,
  FlatList, Alert, Modal, ScrollView, SafeAreaView, StatusBar
} from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { Audio } from 'expo-av';
import * as DocumentPicker from 'expo-document-picker';

// ============================================================================
// 1. DATABASE CONNECTION (Replace with your free Supabase URL & Anon Key)
// ============================================================================
const SUPABASE_URL = 'https://YOUR_PROJECT_ID.supabase.co';
const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Built-in voice intro for Promo Mode ("Listen to this choone...")
const PROMO_INTRO_URL = 'https://soundhelix.com';

export default function App() {
  // Auth & Mandatory Terms State
  const [phoneInput, setPhoneInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [currentUser, setCurrentUser] = useState(null);

  // Navigation & Filter State
  const [activeTab, setActiveTab] = useState('CALL'); // CALL | CHARTS | UPLOAD
  const [categoryFilter, setCategoryFilter] = useState('ALL'); // ALL | INDIE | PRANKS | COUPLES | MAINSTREAM
  const [searchQuery, setSearchQuery] = useState('');

  // Music Library & Selection State
  const [tracks, setTracks] = useState([]);
  const [unlockedIds, setUnlockedIds] = useState([]);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [previewSound, setPreviewSound] = useState(null);
  const [previewingId, setPreviewingId] = useState(null);

  // Dialler & Call Mode State
  const [callMode, setCallMode] = useState('NORMAL'); // NORMAL | PROMO_GRADE
  const [receiverNumber, setReceiverNumber] = useState('');

  // Incoming Call & 1-5 Grading State
  const [incomingCall, setIncomingCall] = useState(null);
  const [activeRingSound, setActiveRingSound] = useState(null);
  const [gradeModalVisible, setGradeModalVisible] = useState(false);

  // Free Indie Artist Upload State
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadArtist, setUploadArtist] = useState('');
  const [pickedFile, setPickedFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  // Allow audio to play out loud even if phone silent switch is on
  useEffect(() => {
    Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      shouldDuckAndroid: false,
    });
  }, []);

  // Load tracks & listen for incoming calls once signed in
  useEffect(() => {
    if (!currentUser) return;
    fetchTracks();
    fetchPurchases();

    const channel = supabase
      .channel('choonering-live-calls')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'calls',
          filter: `receiver_number=eq.${currentUser.phone_number}`,
        },
        (payload) => handleIncomingCall(payload.new)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUser]);

  // ==========================================================================
  // AUTHENTICATION & TERMS CONSENT
  // ==========================================================================
  async function handleAgreeAndEnter() {
    const cleanPhone = phoneInput.trim();
    if (!cleanPhone) {
      Alert.alert('Mobile Number Needed', 'Please enter your phone number to register.');
      return;
    }

    const { data, error } = await supabase
      .from('users')
      .upsert(
        {
          phone_number: cleanPhone,
          display_name: nameInput.trim() || cleanPhone,
          accepted_terms: true,
        },
        { onConflict: 'phone_number' }
      )
      .select()
      .single();

    if (error) {
      Alert.alert('Database Error', error.message);
      return;
    }
    setCurrentUser(data);
  }

  // ==========================================================================
  // LIBRARY, PREVIEW & PURCHASE LOGIC
  // ==========================================================================
  async function fetchTracks() {
    const { data } = await supabase
      .from('tracks')
      .select('*')
      .order('average_rating', { ascending: false });
    if (data) setTracks(data);
  }

  async function fetchPurchases() {
    const { data } = await supabase
      .from('purchases')
      .select('track_id')
      .eq('user_phone', currentUser.phone_number);
    if (data) setUnlockedIds(data.map((r) => r.track_id));
  }

  async function togglePreview(track) {
    if (previewSound) {
      await previewSound.stopAsync();
      await previewSound.unloadAsync();
      setPreviewSound(null);
      if (previewingId === track.id) {
        setPreviewingId(null);
        return;
      }
    }
    const { sound } = await Audio.Sound.createAsync(
      { uri: track.audio_url },
      { shouldPlay: true }
    );
    setPreviewSound(sound);
    setPreviewingId(track.id);
    sound.setOnPlaybackStatusUpdate((status) => {
      if (status.didJustFinish) setPreviewingId(null);
    });
  }

  function handleSelectOrBuyTrack(track) {
    const isUnlocked = track.is_free || unlockedIds.includes(track.id);
    if (isUnlocked) {
      setSelectedTrack(track);
      return;
    }

    Alert.alert(
      `Unlock "${track.title}"`,
      `Buy this ${track.category.toLowerCase()} clip for £${track.price_gbp} to ring any friend's phone?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Unlock £${track.price_gbp}`,
          onPress: async () => {
            await supabase.from('purchases').insert({
              user_phone: currentUser.phone_number,
              track_id: track.id,
            });
            setUnlockedIds([...unlockedIds, track.id]);
            setSelectedTrack(track);
            Alert.alert('Unlocked!', `"${track.title}" is now ready in your library.`);
          },
        },
      ]
    );
  }

  // ==========================================================================
  // DIALLING & RINGING FRIEND'S PHONE
  // ==========================================================================
  async function initiateCustomCall() {
    if (!selectedTrack) {
      Alert.alert('Choose a Tune First', 'Tap any track or prank clip in the list before dialling.');
      return;
    }
    const target = receiverNumber.trim();
    if (!target) {
      Alert.alert('Enter Phone Number', 'Type the mobile number of the friend you want to call.');
      return;
    }

    // Verify receiver has the app and accepted terms
    const { data: receiver } = await supabase
      .from('users')
      .select('phone_number, accepted_terms')
      .eq('phone_number', target)
      .single();

    if (!receiver || !receiver.accepted_terms) {
      Alert.alert(
        'Cannot Ring Number',
        'Both caller and receiver must have ChooneRing installed and have agreed to all terms.'
      );
      return;
    }

    if (previewSound) {
      await previewSound.stopAsync();
      setPreviewingId(null);
    }

    await supabase.from('calls').insert({
      caller_number: currentUser.phone_number,
      receiver_number: target,
      track_id: selectedTrack.id,
      tune_title: selectedTrack.title,
      artist_name: selectedTrack.artist_name,
      audio_url: selectedTrack.audio_url,
      call_mode: callMode,
      status: 'ringing',
    });

    await supabase.rpc('increment_plays', { p_track_id: selectedTrack.id });

    Alert.alert(
      'Ringing Friend!',
      callMode === 'PROMO_GRADE'
        ? `Playing intro + "${selectedTrack.title}" on ${target}'s phone for a 1–5 grade!`
        : `Making ${target}'s phone ring out loud with "${selectedTrack.title}"!`
    );
  }

  // ==========================================================================
  // RECEIVER INCOMING CALL & 1-5 GRADING
  // ==========================================================================
  async function handleIncomingCall(call) {
    setIncomingCall(call);
    try {
      if (call.call_mode === 'PROMO_GRADE') {
        const { sound: intro } = await Audio.Sound.createAsync(
          { uri: PROMO_INTRO_URL },
          { shouldPlay: true }
        );
        setActiveRingSound(intro);
        intro.setOnPlaybackStatusUpdate(async (status) => {
          if (status.didJustFinish) {
            const { sound: indieSong } = await Audio.Sound.createAsync(
              { uri: call.audio_url },
              { shouldPlay: true }
            );
            setActiveRingSound(indieSong);
          }
        });
      } else {
        const { sound: ring } = await Audio.Sound.createAsync(
          { uri: call.audio_url },
          { shouldPlay: true, isLooping: true }
        );
        setActiveRingSound(ring);
      }
    } catch (err) {
      console.log('Audio error:', err);
    }
  }

  async function answerIncomingCall() {
    if (activeRingSound) {
      await activeRingSound.stopAsync();
      await activeRingSound.unloadAsync();
      setActiveRingSound(null);
    }
    if (incomingCall?.call_mode === 'PROMO_GRADE') {
      setGradeModalVisible(true);
    } else {
      setIncomingCall(null);
      Alert.alert('Connected', 'Live voice call active!');
    }
  }

  async function submitTrackGrade(score) {
    await supabase.rpc('rate_track', {
      p_track_id: incomingCall.track_id,
      p_score: score,
    });
    setGradeModalVisible(false);
    setIncomingCall(null);
    fetchTracks();
    Alert.alert('Grade Sent!', `You rated "${incomingCall.tune_title}" ${score}/5. Voice call connected!`);
  }

  // ==========================================================================
  // FREE INDIE ARTIST UPLOAD
Use code with caution.
// ==========================================================================
async function chooseAudioFromDevice() {
const res = await DocumentPicker.getDocumentAsync({ type: 'audio/*' });
if (!res.canceled && res.assets?.length > 0) {
setPickedFile(res.assets[0]);
}
}
async function uploadIndieTrackForFree() {
if (!uploadTitle.trim() || !uploadArtist.trim() || !pickedFile) {
Alert.alert('Missing Details', 'Enter song title, artist name, and select an MP3/WAV file.');
return;
}
setUploading(true);
try {
const ext = pickedFile.name.split('.').pop() || 'mp3';
const fileName = ${Date.now()}.${ext};
const response = await fetch(pickedFile.uri);
const blob = await response.blob();
const { error: storageErr } = await supabase.storage
.from('audio-files')
.upload(fileName, blob, { contentType: 'audio/mpeg' });
if (storageErr) throw storageErr;
const { data: urlData } = supabase.storage
.from('audio-files')
.getPublicUrl(fileName);
await supabase.from('tracks').insert({
title: uploadTitle.trim(),
artist_name: uploadArtist.trim(),
category: 'INDIE',
audio_url: urlData.publicUrl,
is_free: true,
price_gbp: 0,
});
setUploadTitle('');
setUploadArtist('');
setPickedFile(null);
await fetchTracks();
setActiveTab('CALL');
Alert.alert('Published Free!', 'Your song is now live for users to share and grade 1–5!');
} catch (e) {
Alert.alert('Upload Error', e.message);
} finally {
setUploading(false);
}
}
// ==========================================================================
// SCREEN 0: ONBOARDING & MANDATORY CONSENT SCREEN
// ==========================================================================
if (!currentUser) {
return (


);
}
// Filter tracks by category & search bar
const filteredTracks = tracks.filter((item) => {
const matchesCat = categoryFilter === 'ALL' || item.category === categoryFilter;
const matchesSearch =
item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
item.artist_name.toLowerCase().includes(searchQuery.toLowerCase());
return matchesCat && matchesSearch;
});
// ==========================================================================
// MAIN INTEGRATED APP LAYOUT & DESIGN
// ==========================================================================
return (

{/* Header Bar */}
{/* Top Interactive Navigation Tabs */}

{[
{ id: 'CALL', label: 'Library & Call' },
{ id: 'CHARTS', label: 'Indie Chart (1-5)' },
{ id: 'UPLOAD', label: '+ Free Upload' },
].map((tab) => (
<TouchableOpacity
key={tab.id}
style={[styles.navTab, activeTab === tab.id && styles.navTabActive]}
onPress={() => setActiveTab(tab.id)}
>
))}
{/* ====================================================================
SECTION 1: MUSIC/PRANK LIBRARY & CUSTOM PHONE DIALLER
==================================================================== /}
{activeTab === 'CALL' && (
<View style={{ flex: 1 }}>
{/ Search Input */}
<View style={{ paddingHorizontal: 12, paddingTop: 8 }}>

{/* Category Pills */}

{['ALL', 'INDIE', 'PRANKS', 'COUPLES', 'MAINSTREAM'].map((cat) => (
<TouchableOpacity
key={cat}
style={[styles.pill, categoryFilter === cat && styles.pillActive]}
onPress={() => setCategoryFilter(cat)}
>
))}
{/* Interactive Track List */}
<FlatList
data={filteredTracks}
keyExtractor={(item) => item.id.toString()}
contentContainerStyle={{ paddingBottom: 12 }}
renderItem={({ item }) => {
const isUnlocked = item.is_free || unlockedIds.includes(item.id);
const isSelected = selectedTrack?.id === item.id;
return (
<TouchableOpacity
style={[styles.card, isSelected && styles.cardSelected]}
onPress={() => handleSelectOrBuyTrack(item)}
>
<TouchableOpacity
style={styles.playBtn}
onPress={() => togglePreview(item)}
>
<View style={{ flex: 1, marginLeft: 10 }}>
<View style={[styles.priceTag, isUnlocked && styles.freeTag]}>
);
}}
/>
{/* Bottom Interactive Call Console */}


<TouchableOpacity
style={[styles.modeOption, callMode === 'NORMAL' && styles.modeOptionActive]}
onPress={() => setCallMode('NORMAL')}
>
<TouchableOpacity
style={[styles.modeOption, callMode === 'PROMO_GRADE' && styles.modeOptionActive]}
onPress={() => setCallMode('PROMO_GRADE')}
>
)}
{/* ====================================================================
SECTION 2: UNSIGNED ARTIST 1-5 LEADERBOARD (FOR SCOUTS & FANS)
==================================================================== */}
{activeTab === 'CHARTS' && (
<ScrollView style={{ padding: 14 }}>
{tracks
.filter((t) => t.category === 'INDIE')
.map((track, idx) => (
<View style={{ flex: 1 }}>
<View style={{ alignItems: 'flex-end' }}>
))}

)}
{/* ====================================================================
SECTION 3: FREE INDIE ARTIST UPLOAD PORTAL
==================================================================== */}
{activeTab === 'UPLOAD' && (
<ScrollView style={{ padding: 16 }}>
)}
{/* ====================================================================
MODAL A: INCOMING RINGING SCREEN ON RECEIVER'S PHONE
==================================================================== */}
<Modal visible={!!incomingCall && !gradeModalVisible} transparent animationType="slide">

{/* ====================================================================
MODAL B: 1-5 ARTIST GRADING POPUP
==================================================================== */}


{[1, 2, 3, 4, 5].map((num) => (
<TouchableOpacity
key={num}
style={styles.gradeButton}
onPress={() => submitTrackGrade(num)}
>
))}





);
}
// ============================================================================
// VISUAL STYLING & DARK STUDIO THEME
// ============================================================================
const styles = StyleSheet.create({
container: { flex: 1, backgroundColor: '#0a0a0c' },
onboardingBox: { flex: 1, justifyContent: 'center', padding: 24 },
brandTitle: { fontSize: 36, fontWeight: '900', color: '#1db954', letterSpacing: 1, marginBottom: 8 },
brandSubtitle: { fontSize: 15, color: '#bbb', lineHeight: 22, marginBottom: 24 },
consentBox: { backgroundColor: '#16161a', padding: 14, borderRadius: 10, marginBottom: 18, borderLeftWidth: 3, borderLeftColor: '#1db954' },
consentText: { fontSize: 12, color: '#aaa', lineHeight: 18 },
header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#121215' },
headerLogo: { color: '#1db954', fontSize: 18, fontWeight: '900', letterSpacing: 1 },
headerUser: { color: '#888', fontSize: 12 },
navRow: { flexDirection: 'row', paddingHorizontal: 10, paddingVertical: 8, backgroundColor: '#121215', gap: 6 },
navTab: { flex: 1, paddingVertical: 10, borderRadius: 8, backgroundColor: '#1d1d22', alignItems: 'center' },
navTabActive: { backgroundColor: '#1db954' },
navTabText: { color: '#ccc', fontSize: 12, fontWeight: 'bold' },
navTabTextActive: { color: '#000' },
searchBar: { backgroundColor: '#18181d', color: '#fff', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, fontSize: 14 },
pillScroll: { maxHeight: 46, paddingHorizontal: 12, marginVertical: 8 },
pill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: '#1c1c21', marginRight: 8, justifyContent: 'center' },
pillActive: { backgroundColor: '#1db954' },
pillText: { color: '#bbb', fontSize: 12, fontWeight: 'bold' },
pillTextActive: { color: '#000' },
card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#151519', marginHorizontal: 12, marginBottom: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#222228' },
cardSelected: { borderColor: '#1db954', borderWidth: 2, backgroundColor: '#16241b' },
playBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#24242b', justifyContent: 'center', alignItems: 'center' },
playBtnText: { color: '#1db954', fontSize: 14, fontWeight: 'bold' },
cardTitle: { color: '#fff', fontSize: 15, fontWeight: 'bold' },
cardMeta: { color: '#8e8e98', fontSize: 12, marginTop: 3 },
priceTag: { backgroundColor: '#2b2216', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
freeTag: { backgroundColor: '#162b1e' },
priceTagText: { color: '#1db954', fontSize: 11, fontWeight: 'bold' },
diallerConsole: { padding: 14, backgroundColor: '#121215', borderTopWidth: 1, borderTopColor: '#232329' },
modeSelector: { flexDirection: 'row', gap: 8, marginBottom: 10 },
modeOption: { flex: 1, paddingVertical: 9, borderRadius: 8, backgroundColor: '#1e1e24', alignItems: 'center' },
modeOptionActive: { backgroundColor: '#196f3d' },
modeOptionText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
dialInput: { backgroundColor: '#1c1c22', color: '#fff', padding: 13, borderRadius: 10, fontSize: 15, marginBottom: 10 },
input: { backgroundColor: '#18181d', color: '#fff', padding: 14, borderRadius: 10, fontSize: 15, marginBottom: 12 },
greenButton: { backgroundColor: '#1db954', padding: 15, borderRadius: 10, alignItems: 'center' },
greenButtonText: { color: '#000', fontSize: 15, fontWeight: '900' },
filePickerBtn: { backgroundColor: '#1e1e24', padding: 15, borderRadius: 10, alignItems: 'center', marginBottom: 14, borderWidth: 1, borderColor: '#333' },
filePickerText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
pageHeading: { color: '#fff', fontSize: 21, fontWeight: 'bold', marginBottom: 6 },
pageSub: { color: '#999', fontSize: 13, marginBottom: 16, lineHeight: 19 },
chartRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#151519', padding: 14, borderRadius: 10, marginBottom: 8 },
rankNumber: { color: '#1db954', fontSize: 18, fontWeight: '900', width: 36 },
starScore: { color: '#f1c40f', fontSize: 15, fontWeight: 'bold' },
modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', padding: 20 },
modalBox: { backgroundColor: '#18181d', padding: 24, borderRadius: 16, borderWidth: 1, borderColor: '#2c2c34' },
incomingBadge: { color: '#1db954', fontSize: 12, fontWeight: 'bold', letterSpacing: 1 },
callerNumberText: { color: '#fff', fontSize: 28, fontWeight: '900', marginVertical: 8 },
incomingSongText: { color: '#ccc', fontSize: 15, lineHeight: 22, marginBottom: 22 },
gradeRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
gradeButton: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#1db954', justifyContent: 'center', alignItems: 'center' },
gradeButtonText: { color: '#000', fontSize: 20, fontWeight: '900' },
});
