import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { Audio } from 'expo-av';
import * as DocumentPicker from 'expo-document-picker';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const hasSupabaseConfig =
  SUPABASE_URL &&
  SUPABASE_ANON_KEY &&
  !SUPABASE_URL.includes('YOUR_PROJECT') &&
  !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE');

const supabase = hasSupabaseConfig
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const PROMO_INTRO_URL =
  'https://soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3';

const CATEGORIES = ['ALL', 'INDIE', 'PRANKS', 'COUPLES', 'MAINSTREAM'];

export default function App() {
  const [phoneInput, setPhoneInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [activeTab, setActiveTab] = useState('CALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [tracks, setTracks] = useState([]);
  const [unlockedIds, setUnlockedIds] = useState([]);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [previewSound, setPreviewSound] = useState(null);
  const [previewingId, setPreviewingId] = useState(null);
  const [callMode, setCallMode] = useState('NORMAL');
  const [receiverNumber, setReceiverNumber] = useState('');
  const [incomingCall, setIncomingCall] = useState(null);
  const [activeRingSound, setActiveRingSound] = useState(null);
  const [gradeModalVisible, setGradeModalVisible] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadArtist, setUploadArtist] = useState('');
  const [pickedFile, setPickedFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      shouldDuckAndroid: false,
    }).catch(() => {});

    return () => {
      if (previewSound) previewSound.unloadAsync();
      if (activeRingSound) activeRingSound.unloadAsync();
    };
  }, []);

  useEffect(() => {
    if (!supabase || !currentUser) return undefined;

    fetchTracks();
    fetchPurchases();

    const channel = supabase
      .channel(`chooner-live-calls-${currentUser.phone_number}`)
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

  const filteredTracks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return tracks.filter((track) => {
      const matchesCategory =
        categoryFilter === 'ALL' || track.category === categoryFilter;
      const matchesSearch =
        !query ||
        track.title?.toLowerCase().includes(query) ||
        track.artist_name?.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [tracks, categoryFilter, searchQuery]);

  async function handleAgreeAndEnter() {
    if (!supabase) {
      Alert.alert('Setup needed', 'Add your Supabase environment variables first.');
      return;
    }

    const cleanPhone = phoneInput.trim();
    if (!cleanPhone) {
      Alert.alert('Mobile number needed', 'Enter the phone number you want to register.');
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
      Alert.alert('Registration failed', error.message);
      return;
    }
    setCurrentUser(data);
  }

  async function fetchTracks() {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('tracks')
      .select('*')
      .order('average_rating', { ascending: false });
    if (!error) setTracks(data || []);
  }

  async function fetchPurchases() {
    if (!supabase || !currentUser) return;
    const { data, error } = await supabase
      .from('purchases')
      .select('track_id')
      .eq('user_phone', currentUser.phone_number);
    if (!error) setUnlockedIds((data || []).map((row) => row.track_id));
  }

  async function stopPreview() {
    if (!previewSound) return;
    await previewSound.stopAsync().catch(() => {});
    await previewSound.unloadAsync().catch(() => {});
    setPreviewSound(null);
  }

  async function togglePreview(track) {
    if (previewSound) {
      await stopPreview();
      if (previewingId === track.id) {
        setPreviewingId(null);
        return;
      }
    }

    try {
      const { sound } = await Audio.Sound.createAsync(
        { uri: track.audio_url },
        { shouldPlay: true }
      );
      setPreviewSound(sound);
      setPreviewingId(track.id);
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.didJustFinish) setPreviewingId(null);
      });
    } catch (error) {
      Alert.alert('Preview unavailable', error.message);
    }
  }

  async function handleSelectOrBuyTrack(track) {
    const unlocked = track.is_free || unlockedIds.includes(track.id);
    if (unlocked) {
      setSelectedTrack(track);
      return;
    }

    Alert.alert(
      `Unlock "${track.title}"`,
      `Unlock this ${track.category.toLowerCase()} clip for £${track.price_gbp}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Unlock £${track.price_gbp}`,
          onPress: async () => {
            if (!supabase) return;
            const { error } = await supabase.from('purchases').insert({
              user_phone: currentUser.phone_number,
              track_id: track.id,
            });
            if (error) {
              Alert.alert('Unlock failed', error.message);
              return;
            }
            setUnlockedIds((ids) => [...ids, track.id]);
            setSelectedTrack(track);
            Alert.alert('Unlocked', `"${track.title}" is ready to ring.`);
          },
        },
      ]
    );
  }

  async function initiateCustomCall() {
    if (!selectedTrack) {
      Alert.alert('Choose a track', 'Select a track or clip before dialling.');
      return;
    }
    const target = receiverNumber.trim();
    if (!target) {
      Alert.alert('Enter a phone number', 'Type the number you want to call.');
      return;
    }

    if (!supabase) return;
    const { data: receiver, error } = await supabase
      .from('users')
      .select('phone_number, accepted_terms')
      .eq('phone_number', target)
      .maybeSingle();

    if (error || !receiver?.accepted_terms) {
      Alert.alert(
        'Cannot ring number',
        'Both caller and receiver must be registered and have accepted the terms.'
      );
      return;
    }

    await stopPreview();

    const { error: callError } = await supabase.from('calls').insert({
      caller_number: currentUser.phone_number,
      receiver_number: target,
      track_id: selectedTrack.id,
      tune_title: selectedTrack.title,
      artist_name: selectedTrack.artist_name,
      audio_url: selectedTrack.audio_url,
      call_mode: callMode,
      status: 'ringing',
    });

    if (callError) {
      Alert.alert('Call failed', callError.message);
      return;
    }

    await supabase.rpc('increment_plays', { p_track_id: selectedTrack.id });
    Alert.alert(
      'Ringing',
      callMode === 'PROMO_GRADE'
        ? `Playing a promo intro and "${selectedTrack.title}" for a 1-5 grade.`
        : `Ringing ${target} with "${selectedTrack.title}".`
    );
  }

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
            await intro.unloadAsync().catch(() => {});
            const { sound: song } = await Audio.Sound.createAsync(
              { uri: call.audio_url },
              { shouldPlay: true }
            );
            setActiveRingSound(song);
          }
        });
      } else {
        const { sound } = await Audio.Sound.createAsync(
          { uri: call.audio_url },
          { shouldPlay: true, isLooping: true }
        );
        setActiveRingSound(sound);
      }
    } catch (error) {
      console.log('Audio error:', error);
    }
  }

  async function answerIncomingCall() {
    if (activeRingSound) {
      await activeRingSound.stopAsync().catch(() => {});
      await activeRingSound.unloadAsync().catch(() => {});
      setActiveRingSound(null);
    }
    if (incomingCall?.call_mode === 'PROMO_GRADE') {
      setGradeModalVisible(true);
    } else {
      setIncomingCall(null);
      Alert.alert('Connected', 'Live voice call active.');
    }
  }

  async function submitTrackGrade(score) {
    if (!supabase || !incomingCall) return;
    const { error } = await supabase.rpc('rate_track', {
      p_track_id: incomingCall.track_id,
      p_score: score,
    });
    if (error) {
      Alert.alert('Grade failed', error.message);
      return;
    }
    setGradeModalVisible(false);
    setIncomingCall(null);
    await fetchTracks();
    Alert.alert('Grade sent', `You rated "${incomingCall.tune_title}" ${score}/5.`);
  }

  async function chooseAudioFromDevice() {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'audio/*',
      copyToCacheDirectory: true,
    });
    if (!result.canceled && result.assets?.length) {
      setPickedFile(result.assets[0]);
    }
  }

  async function uploadIndieTrackForFree() {
    if (!uploadTitle.trim() || !uploadArtist.trim() || !pickedFile) {
      Alert.alert('Missing details', 'Enter a title and artist, then select an audio file.');
      return;
    }
    if (!supabase) return;

    setUploading(true);
    try {
      const ext = pickedFile.name?.split('.').pop() || 'mp3';
      const fileName = `${Date.now()}.${ext}`;
      const response = await fetch(pickedFile.uri);
      const blob = await response.blob();
      const { error: storageError } = await supabase.storage
        .from('audio-files')
        .upload(fileName, blob, {
          contentType: pickedFile.mimeType || 'audio/mpeg',
        });
      if (storageError) throw storageError;

      const { data: urlData } = supabase.storage
        .from('audio-files')
        .getPublicUrl(fileName);

      const { error: trackError } = await supabase.from('tracks').insert({
        title: uploadTitle.trim(),
        artist_name: uploadArtist.trim(),
        category: 'INDIE',
        audio_url: urlData.publicUrl,
        is_free: true,
        price_gbp: 0,
      });
      if (trackError) throw trackError;

      setUploadTitle('');
      setUploadArtist('');
      setPickedFile(null);
      await fetchTracks();
      setActiveTab('CALL');
      Alert.alert('Published', 'Your track is live and free to share.');
    } catch (error) {
      Alert.alert('Upload failed', error.message);
    } finally {
      setUploading(false);
    }
  }

  if (!hasSupabaseConfig) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" />
        <View style={styles.setupBox}>
          <Text style={styles.brandTitle}>ChooneRing</Text>
          <Text style={styles.pageSub}>
            Copy .env.example to .env, add your Supabase URL and anonymous key,
            then restart Expo.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!currentUser) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" />
        <View style={styles.onboardingBox}>
          <Text style={styles.brandTitle}>ChooneRing</Text>
          <Text style={styles.brandSubtitle}>
            Make music your ringtone. Discover indie artists and ring friends.
          </Text>
          <View style={styles.consentBox}>
            <Text style={styles.consentText}>
              By continuing, you confirm that you have permission to call the
              numbers you enter and accept the app terms.
            </Text>
          </View>
          <TextInput
            style={styles.input}
            placeholder="Display name"
            placeholderTextColor="#777"
            value={nameInput}
            onChangeText={setNameInput}
          />
          <TextInput
            style={styles.input}
            placeholder="Mobile number"
            placeholderTextColor="#777"
            keyboardType="phone-pad"
            value={phoneInput}
            onChangeText={setPhoneInput}
          />
          <TouchableOpacity style={styles.greenButton} onPress={handleAgreeAndEnter}>
            <Text style={styles.greenButtonText}>Agree & Enter</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.headerLogo}>CHOONERING</Text>
        <Text style={styles.headerUser}>{currentUser.display_name}</Text>
      </View>

      <View style={styles.navRow}>
        {[
          ['CALL', 'Library & Call'],
          ['CHARTS', 'Indie Chart'],
          ['UPLOAD', 'Free Upload'],
        ].map(([id, label]) => (
          <TouchableOpacity
            key={id}
            style={[styles.navTab, activeTab === id && styles.navTabActive]}
            onPress={() => setActiveTab(id)}
          >
            <Text
              style={[
                styles.navTabText,
                activeTab === id && styles.navTabTextActive,
              ]}
            >
              {label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {activeTab === 'CALL' && (
        <View style={{ flex: 1 }}>
          <View style={{ paddingHorizontal: 12, paddingTop: 8 }}>
            <TextInput
              style={styles.searchBar}
              placeholder="Search track or artist"
              placeholderTextColor="#777"
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
          </View>
          <ScrollView
            horizontal
            style={styles.pillScroll}
            showsHorizontalScrollIndicator={false}
          >
            {CATEGORIES.map((category) => (
              <TouchableOpacity
                key={category}
                style={[
                  styles.pill,
                  categoryFilter === category && styles.pillActive,
                ]}
                onPress={() => setCategoryFilter(category)}
              >
                <Text
                  style={[
                    styles.pillText,
                    categoryFilter === category && styles.pillTextActive,
                  ]}
                >
                  {category}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <FlatList
            data={filteredTracks}
            keyExtractor={(item) => item.id.toString()}
            contentContainerStyle={{ paddingBottom: 12 }}
            ListEmptyComponent={
              <Text style={styles.emptyText}>No tracks found.</Text>
            }
            renderItem={({ item }) => {
              const unlocked = item.is_free || unlockedIds.includes(item.id);
              const selected = selectedTrack?.id === item.id;
              return (
                <TouchableOpacity
                  style={[styles.card, selected && styles.cardSelected]}
                  onPress={() => handleSelectOrBuyTrack(item)}
                >
                  <TouchableOpacity
                    style={styles.playBtn}
                    onPress={() => togglePreview(item)}
                  >
                    <Text style={styles.playBtnText}>
                      {previewingId === item.id ? '■' : '▶'}
                    </Text>
                  </TouchableOpacity>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.cardTitle}>{item.title}</Text>
                    <Text style={styles.cardMeta}>
                      {item.artist_name} · {item.category}
                    </Text>
                  </View>
                  <View style={[styles.priceTag, unlocked && styles.freeTag]}>
                    <Text style={styles.priceTagText}>
                      {unlocked ? 'FREE / UNLOCKED' : `£${item.price_gbp}`}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            }}
          />

          <View style={styles.diallerConsole}>
            <View style={styles.modeSelector}>
              {[
                ['NORMAL', 'Normal ring'],
                ['PROMO_GRADE', 'Promo + grade'],
              ].map(([mode, label]) => (
                <TouchableOpacity
                  key={mode}
                  style={[
                    styles.modeOption,
                    callMode === mode && styles.modeOptionActive,
                  ]}
                  onPress={() => setCallMode(mode)}
                >
                  <Text style={styles.modeOptionText}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.dialInput}
              placeholder="Receiver mobile number"
              placeholderTextColor="#777"
              keyboardType="phone-pad"
              value={receiverNumber}
              onChangeText={setReceiverNumber}
            />
            <TouchableOpacity
              style={styles.greenButton}
              onPress={initiateCustomCall}
            >
              <Text style={styles.greenButtonText}>Ring Phone</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {activeTab === 'CHARTS' && (
        <ScrollView style={{ padding: 14 }}>
          <Text style={styles.pageHeading}>Indie Chart</Text>
          <Text style={styles.pageSub}>Ranked by average fan rating.</Text>
          {tracks
            .filter((track) => track.category === 'INDIE')
            .sort(
              (a, b) =>
                (b.average_rating || 0) - (a.average_rating || 0)
            )
            .map((track, index) => (
              <View key={track.id} style={styles.chartRow}>
                <Text style={styles.rankNumber}>#{index + 1}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{track.title}</Text>
                  <Text style={styles.cardMeta}>{track.artist_name}</Text>
                </View>
                <Text style={styles.starScore}>
                  ★ {Number(track.average_rating || 0).toFixed(1)}
                </Text>
              </View>
            ))}
        </ScrollView>
      )}

      {activeTab === 'UPLOAD' && (
        <ScrollView style={{ padding: 16 }}>
          <Text style={styles.pageHeading}>Free Indie Upload</Text>
          <Text style={styles.pageSub}>
            Upload a track for free so fans can share it and grade it.
          </Text>
          <TextInput
            style={styles.input}
            placeholder="Track title"
            placeholderTextColor="#777"
            value={uploadTitle}
            onChangeText={setUploadTitle}
          />
          <TextInput
            style={styles.input}
            placeholder="Artist name"
            placeholderTextColor="#777"
            value={uploadArtist}
            onChangeText={setUploadArtist}
          />
          <TouchableOpacity
            style={styles.filePickerBtn}
            onPress={chooseAudioFromDevice}
          >
            <Text style={styles.filePickerText}>
              {pickedFile ? pickedFile.name : 'Choose MP3 or WAV'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.greenButton, uploading && { opacity: 0.6 }]}
            onPress={uploadIndieTrackForFree}
            disabled={uploading}
          >
            <Text style={styles.greenButtonText}>
              {uploading ? 'Uploading...' : 'Publish Free'}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      <Modal
        visible={!!incomingCall && !gradeModalVisible}
        transparent
        animationType="slide"
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.incomingBadge}>INCOMING CHOONERING</Text>
            <Text style={styles.callerNumberText}>
              {incomingCall?.caller_number}
            </Text>
            <Text style={styles.incomingSongText}>
              {incomingCall?.tune_title} · {incomingCall?.artist_name}
            </Text>
            <TouchableOpacity
              style={styles.greenButton}
              onPress={answerIncomingCall}
            >
              <Text style={styles.greenButtonText}>Answer</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={gradeModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.incomingBadge}>RATE THIS TRACK</Text>
            <Text style={styles.callerNumberText}>
              {incomingCall?.tune_title}
            </Text>
            <Text style={styles.incomingSongText}>
              Give {incomingCall?.artist_name} a score from 1 to 5.
            </Text>
            <View style={styles.gradeRow}>
              {[1, 2, 3, 4, 5].map((score) => (
                <TouchableOpacity
                  key={score}
                  style={styles.gradeButton}
                  onPress={() => submitTrackGrade(score)}
                >
                  <Text style={styles.gradeButtonText}>{score}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0c' },
  setupBox: { flex: 1, justifyContent: 'center', padding: 24 },
  onboardingBox: { flex: 1, justifyContent: 'center', padding: 24 },
  brandTitle: {
    fontSize: 36,
    fontWeight: '900',
    color: '#1db954',
    letterSpacing: 1,
    marginBottom: 8,
  },
  brandSubtitle: {
    fontSize: 15,
    color: '#bbb',
    lineHeight: 22,
    marginBottom: 24,
  },
  consentBox: {
    backgroundColor: '#16161a',
    padding: 14,
    borderRadius: 10,
    marginBottom: 18,
    borderLeftWidth: 3,
    borderLeftColor: '#1db954',
  },
  consentText: { fontSize: 12, color: '#aaa', lineHeight: 18 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#121215',
  },
  headerLogo: {
    color: '#1db954',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1,
  },
  headerUser: { color: '#888', fontSize: 12 },
  navRow: {
    flexDirection: 'row',
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#121215',
    gap: 6,
  },
  navTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#1d1d22',
    alignItems: 'center',
  },
  navTabActive: { backgroundColor: '#1db954' },
  navTabText: { color: '#ccc', fontSize: 12, fontWeight: 'bold' },
  navTabTextActive: { color: '#000' },
  searchBar: {
    backgroundColor: '#18181d',
    color: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    fontSize: 14,
  },
  pillScroll: { maxHeight: 46, paddingHorizontal: 12, marginVertical: 8 },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#1c1c21',
    marginRight: 8,
    justifyContent: 'center',
  },
  pillActive: { backgroundColor: '#1db954' },
  pillText: { color: '#bbb', fontSize: 12, fontWeight: 'bold' },
  pillTextActive: { color: '#000' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#151519',
    marginHorizontal: 12,
    marginBottom: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#222228',
  },
  cardSelected: {
    borderColor: '#1db954',
    borderWidth: 2,
    backgroundColor: '#16241b',
  },
  playBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#24242b',
    justifyContent: 'center',
    alignItems: 'center',
  },
  playBtnText: { color: '#1db954', fontSize: 14, fontWeight: 'bold' },
  cardTitle: { color: '#fff', fontSize: 15, fontWeight: 'bold' },
  cardMeta: { color: '#8e8e98', fontSize: 12, marginTop: 3 },
  priceTag: {
    backgroundColor: '#2b2216',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  freeTag: { backgroundColor: '#162b1e' },
  priceTagText: { color: '#1db954', fontSize: 11, fontWeight: 'bold' },
  diallerConsole: {
    padding: 14,
    backgroundColor: '#121215',
    borderTopWidth: 1,
    borderTopColor: '#232329',
  },
  modeSelector: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  modeOption: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#1e1e24',
    alignItems: 'center',
  },
  modeOptionActive: { backgroundColor: '#196f3d' },
  modeOptionText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  dialInput: {
    backgroundColor: '#1c1c22',
    color: '#fff',
    padding: 13,
    borderRadius: 10,
    fontSize: 15,
    marginBottom: 10,
  },
  input: {
    backgroundColor: '#18181d',
    color: '#fff',
    padding: 14,
    borderRadius: 10,
    fontSize: 15,
    marginBottom: 12,
  },
  greenButton: {
    backgroundColor: '#1db954',
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
  },
  greenButtonText: { color: '#000', fontSize: 15, fontWeight: '900' },
  filePickerBtn: {
    backgroundColor: '#1e1e24',
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#333',
  },
  filePickerText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  pageHeading: {
    color: '#fff',
    fontSize: 21,
    fontWeight: 'bold',
    marginBottom: 6,
  },
  pageSub: { color: '#999', fontSize: 13, marginBottom: 16, lineHeight: 19 },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#151519',
    padding: 14,
    borderRadius: 10,
    marginBottom: 8,
  },
  rankNumber: {
    color: '#1db954',
    fontSize: 18,
    fontWeight: '900',
    width: 36,
  },
  starScore: { color: '#f1c40f', fontSize: 15, fontWeight: 'bold' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    justifyContent: 'center',
    padding: 20,
  },
  modalBox: {
    backgroundColor: '#18181d',
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#2c2c34',
  },
  incomingBadge: {
    color: '#1db954',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  callerNumberText: {
    color: '#fff',
    fontSize: 28,
    fontWeight: '900',
    marginVertical: 8,
  },
  incomingSongText: {
    color: '#ccc',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 22,
  },
  gradeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  gradeButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#1db954',
    justifyContent: 'center',
    alignItems: 'center',
  },
  gradeButtonText: { color: '#000', fontSize: 20, fontWeight: '900' },
  emptyText: { color: '#999', textAlign: 'center', marginTop: 30 },
});
