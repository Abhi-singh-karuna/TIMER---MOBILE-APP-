import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Pressable, ScrollView, Keyboard, ActivityIndicator, useWindowDimensions, StyleSheet } from 'react-native';
import Animated, {
    FadeIn,
    FadeOut,
    SlideInDown,
    SlideOutDown,
    runOnJS,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { DayReview } from '../../../constants/data';

export interface DayReviewStats {
    productive: string;
    done: string;
    spent: string;
    /** e.g. "of ₹1,500" when a budget was planned for the day. */
    spentNote?: string;
}

interface DayReviewSheetProps {
    visible: boolean;
    day: string;
    dayLabel: string;
    stats: DayReviewStats;
    initial?: DayReview;
    keyboardHeight: number;
    topInset: number;
    bottomInset: number;
    /** May return a promise: the page stays open (with the loader) until it resolves. */
    onSave: (review: DayReview) => void | Promise<void>;
    onClose: () => void;
}

const LABELS = ['', 'Rough day', 'Below average', 'Okay', 'Good day', 'Great day'];
const COLORS = ['#8B8D96', '#FF6F61', '#FFA75C', '#FFD54F', '#A6E36E', '#5EEA8A'];
const MOODS = ['Focused', 'Calm', 'Tired', 'Stressed', 'Energetic', 'Distracted'];
const TABS = [
    { key: 'win', label: 'WIN', color: '#7EE08A', q: 'What good have I done today?', hint: 'Franklin asked this every evening. Even a small thing counts.', ph: 'Write your win…' },
    { key: 'poorly', label: 'WENT POORLY', color: '#9CC2FF', q: 'What went poorly, and what did it teach me?', hint: 'The Stoic review. Be honest, not harsh.', ph: 'What did not go well…' },
    { key: 'change', label: 'CHANGE', color: '#FFA75C', q: 'What will I do differently tomorrow?', hint: 'One small, specific change beats a big promise.', ph: 'One change for tomorrow…' },
    { key: 'top3', label: 'TOMORROW', color: '#FFD54F', q: "Tomorrow's top 3", hint: 'Plan tomorrow before closing the day, so nothing stays open in your head.', ph: '' },
] as const;

const ORB = 40;
const SUNK = 'inset 0 2px 7px rgba(0,0,0,0.9), 0 1px 0 rgba(255,255,255,0.05)';

function Orb({ n, rating, onPress }: { n: number; rating: number; onPress: () => void }) {
    const filled = n <= rating;
    const fill = useSharedValue(filled ? 1 : 0);
    useEffect(() => {
        fill.value = withTiming(filled ? 1 : 0, { duration: 450 });
    }, [filled, fill]);
    const fillStyle = useAnimatedStyle(() => ({ height: fill.value * ORB }));
    const c = COLORS[n];
    return (
        <Pressable onPress={onPress} hitSlop={4} style={styles.orbCell}>
            <Animated.View style={[styles.orb, n === rating && { boxShadow: `0 0 14px ${c}AA` }]}>
                <Animated.View style={[styles.orbFill, { backgroundColor: c }, fillStyle]} />
                <Text style={[styles.orbNum, filled && { color: '#1A1200' }]}>{n}</Text>
            </Animated.View>
        </Pressable>
    );
}

export default function DayReviewSheet({ visible, day, dayLabel, stats, initial, keyboardHeight, topInset, bottomInset, onSave, onClose }: DayReviewSheetProps) {
    const { height: winH } = useWindowDimensions();
    // swipe the sheet down to close it
    const dragY = useSharedValue(0);
    const closeRef = useRef<() => void>(() => {});
    const triggerClose = useCallback(() => closeRef.current(), []);
    const pan = Gesture.Pan()
        .activeOffsetY(10)
        .failOffsetX([-30, 30])
        .onUpdate((e) => { dragY.value = Math.max(0, e.translationY); })
        .onEnd((e) => {
            if (e.translationY > 110 || e.velocityY > 900) runOnJS(triggerClose)();
            dragY.value = withTiming(0, { duration: 200 });
        });
    const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.value }] }));
    const [rating, setRating] = useState(0);
    const [mood, setMood] = useState<string[]>([]);
    const [tab, setTab] = useState(0);
    const [texts, setTexts] = useState({ win: '', poorly: '', change: '' });
    const [top3, setTop3] = useState(['', '', '']);
    const [editing, setEditing] = useState(false);
    const [closing, setClosing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [confirmDiscard, setConfirmDiscard] = useState(false);
    const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        if (!visible) return;
        setRating(initial?.rating ?? 0);
        setMood(initial?.mood ?? []);
        setTexts({ win: initial?.win ?? '', poorly: initial?.poorly ?? '', change: initial?.change ?? '' });
        setTop3([0, 1, 2].map(i => initial?.top3?.[i] ?? ''));
        setTab(0);
        setEditing(false);
        setClosing(false);
        setSaving(false);
        setConfirmDiscard(false);
    }, [visible, initial]);

    useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

    if (!visible) return null;
    // a slide-up sheet: the planner stays visible above it
    const sheetH = Math.max(320, Math.min(winH * 0.9, winH - topInset - 12) - keyboardHeight);

    const glow = COLORS[rating] ?? COLORS[0];
    const accent = rating ? glow : '#7EE08A';
    const canSave = !!(rating > 0 || texts.win.trim() || texts.poorly.trim() || texts.change.trim() || top3.some(t => t.trim()));
    // anything typed or picked that is not saved yet
    const norm = (a: string[]) => a.map(x => x.trim()).filter(Boolean).join('\u0001');
    const dirty =
        rating !== (initial?.rating ?? 0) ||
        mood.join('\u0001') !== (initial?.mood ?? []).join('\u0001') ||
        texts.win.trim() !== (initial?.win ?? '') ||
        texts.poorly.trim() !== (initial?.poorly ?? '') ||
        texts.change.trim() !== (initial?.change ?? '') ||
        norm(top3) !== norm(initial?.top3 ?? []);
    const requestClose = () => {
        if (closing || saving) return;
        if (dirty) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); setConfirmDiscard(true); }
        else onClose();
    };

    closeRef.current = requestClose;

    const save = () => {
        if (!canSave || closing || saving) return;
        Keyboard.dismiss();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        // show the loader first, then do the (heavy) save so the screen does not look frozen
        setSaving(true);
        setTimeout(commitSave, 60);
    };

    const commitSave = async () => {
        try {
            await Promise.resolve(onSave({
            day,
            rating,
            mood,
            win: texts.win.trim(),
            poorly: texts.poorly.trim(),
            change: texts.change.trim(),
            top3: top3.map(t => t.trim()).filter(Boolean),
            savedAt: Date.now(),
            }));
        } catch (e) {
            console.error('Failed to save review:', e);
        }
        // keep the loader up until the app has finished updating
        await new Promise<void>(resolve => { requestAnimationFrame(() => setTimeout(resolve, 350)); });
        setSaving(false);
        setClosing(true);
        closeTimer.current = setTimeout(onClose, 1400);
    };

    const t = TABS[tab];

    return (
        <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(160)} style={styles.backdrop}>
            <Pressable style={StyleSheet.absoluteFill} onPress={requestClose} />
            <Animated.View
                entering={SlideInDown.duration(280)}
                exiting={SlideOutDown.duration(200)}
                style={{ height: sheetH, marginBottom: keyboardHeight }}
            >
            <Animated.View style={[styles.sheet, { flex: 1, paddingBottom: keyboardHeight > 0 ? 8 : Math.max(bottomInset, 10) }, dragStyle]}>
            <LinearGradient colors={[`${glow}44`, `${glow}00`]} style={styles.glow} pointerEvents="none" />
            <GestureDetector gesture={pan}>
            <View collapsable={false}>
            <View style={styles.grab} />

            <View style={styles.topRow}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.eyebrow}>DAILY REVIEW · {dayLabel}</Text>
                    <Text style={styles.title}>How was your day?</Text>
                </View>
                <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={save}
                    disabled={!canSave}
                    style={[
                        styles.saveBtn,
                        { borderColor: `${accent}77`, boxShadow: `inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -3px 0 rgba(0,0,0,0.35), 0 0 16px ${accent}33, 0 6px 12px rgba(0,0,0,0.6)` },
                        !canSave && { opacity: 0.4 },
                    ]}
                >
                    <LinearGradient colors={[`${accent}55`, `${accent}1A`]} style={StyleSheet.absoluteFill} pointerEvents="none" />
                    <MaterialIcons name="check" size={17} color={accent} />
                </TouchableOpacity>
                <TouchableOpacity style={styles.closeBtn} activeOpacity={0.7} onPress={requestClose}>
                    <MaterialIcons name="close" size={15} color="#FFFFFF" />
                </TouchableOpacity>
            </View>

            </View>
            </GestureDetector>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                {editing ? (
                    <Animated.View entering={FadeIn.duration(150)} style={styles.recap}>
                        <View style={[styles.recapDot, { backgroundColor: glow }]} />
                        <Text style={styles.recapText} numberOfLines={1}>
                            {rating ? `${rating}/5 · ${LABELS[rating]}` : 'Not rated'}{mood.length ? `  ·  ${mood.join(', ')}` : ''}
                        </Text>
                    </Animated.View>
                ) : (
                    <>
                        <View style={styles.statRow}>
                            <View style={styles.stat}><Text style={styles.statLabel}>PRODUCTIVE</Text><Text style={[styles.statValue, { color: '#5EEA8A' }]}>{stats.productive}</Text></View>
                            <View style={styles.stat}><Text style={styles.statLabel}>DONE</Text><Text style={styles.statValue}>{stats.done}</Text></View>
                            <View style={styles.stat}>
                                <Text style={styles.statLabel}>SPENT</Text>
                                <Text style={[styles.statValue, { color: '#FFD54F' }]}>{stats.spent}</Text>
                                {!!stats.spentNote && <Text style={styles.statNote}>{stats.spentNote}</Text>}
                            </View>
                        </View>

                        <View>
                            <View style={styles.orbRow}>
                                {[1, 2, 3, 4, 5].map(n => (
                                    <Orb key={n} n={n} rating={rating} onPress={() => { Haptics.selectionAsync(); setRating(n); }} />
                                ))}
                            </View>
                            <Text style={[styles.rateLabel, { color: rating ? glow : 'rgba(255,255,255,0.55)' }]}>
                                {rating ? `${LABELS[rating]}  ·  ${rating} out of 5` : 'Tap to rate your day'}
                            </Text>
                        </View>

                        <View style={styles.chips}>
                            {MOODS.map(m => {
                                const on = mood.includes(m);
                                return (
                                    <TouchableOpacity key={m} activeOpacity={0.8} style={[styles.chip, on && styles.chipOn]} onPress={() => { Haptics.selectionAsync(); setMood(on ? mood.filter(x => x !== m) : [...mood, m]); }}>
                                        <Text style={[styles.chipText, on && { color: '#000000' }]}>{m}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </>
                )}

                <View style={styles.tabs}>
                    {TABS.map((x, i) => (
                        <TouchableOpacity key={x.key} activeOpacity={0.8} style={[styles.tab, tab === i && { backgroundColor: x.color }]} onPress={() => { Haptics.selectionAsync(); setTab(i); }}>
                            <Text style={[styles.tabText, tab === i && { color: '#0A0A0A' }]} numberOfLines={1}>{x.label}</Text>
                        </TouchableOpacity>
                    ))}
                </View>

                <View style={[styles.pane, editing && { minHeight: 300 }]}>
                    <Text style={[styles.paneLabel, { color: t.color }]}>{t.label}</Text>
                    <Text style={styles.paneQ}>{t.q}</Text>
                    <Text style={styles.paneHint}>{t.hint}</Text>
                    {t.key === 'top3' ? (
                        <View style={{ marginTop: 4 }}>
                            {top3.map((v, i) => (
                                <View key={i} style={styles.topRowItem}>
                                    <View style={styles.topNum}><Text style={styles.topNumText}>{i + 1}</Text></View>
                                    <TextInput
                                        style={styles.topInput}
                                        value={v}
                                        onChangeText={(x) => setTop3(top3.map((o, k) => (k === i ? x : o)))}
                                        placeholder={`Most important thing ${i + 1}`}
                                        placeholderTextColor="#5D606B"
                                        returnKeyType="done"
                                    />
                                </View>
                            ))}
                        </View>
                    ) : (
                        <TextInput
                            style={styles.paneInput}
                            multiline
                            value={texts[t.key]}
                            onChangeText={(x) => setTexts({ ...texts, [t.key]: x })}
                            onFocus={() => setEditing(true)}
                            onBlur={() => setEditing(false)}
                            placeholder={t.ph}
                            placeholderTextColor="#5D606B"
                            textAlignVertical="top"
                        />
                    )}
                </View>
            </ScrollView>

            {confirmDiscard && (
                <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={styles.confirmWrap}>
                    <View style={styles.confirmCard}>
                        <Text style={styles.confirmTitle}>Close without saving?</Text>
                        <Text style={styles.confirmSub}>What you wrote in this review will be lost.</Text>
                        <View style={styles.confirmRow}>
                            <TouchableOpacity activeOpacity={0.8} style={[styles.confirmBtn, styles.confirmKeep]} onPress={() => setConfirmDiscard(false)}>
                                <Text style={styles.confirmKeepText}>KEEP EDITING</Text>
                            </TouchableOpacity>
                            <TouchableOpacity activeOpacity={0.8} style={[styles.confirmBtn, styles.confirmDiscard]} onPress={() => { setConfirmDiscard(false); onClose(); }}>
                                <Text style={styles.confirmDiscardText}>DISCARD</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </Animated.View>
            )}

            {saving && (
                <Animated.View entering={FadeIn.duration(120)} style={styles.closed}>
                    <ActivityIndicator size="large" color={accent} />
                    <Text style={styles.closedTitle}>Saving…</Text>
                </Animated.View>
            )}

            {closing && (
                <Animated.View entering={FadeIn.duration(300)} style={styles.closed}>
                    <View style={styles.closedRing}>
                        <MaterialIcons name="check" size={40} color="#7EE08A" />
                    </View>
                    <Text style={styles.closedTitle}>Day closed</Text>
                    <Text style={styles.closedSub}>Reviewed, tomorrow planned. Your mind can let go of today.</Text>
                </Animated.View>
            )}
            </Animated.View>
            </Animated.View>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    backdrop: { ...StyleSheet.absoluteFill, zIndex: 7000, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
    sheet: {
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        backgroundColor: '#0E1014',
        borderTopWidth: 1,
        borderColor: 'rgba(255,255,255,0.09)',
        paddingHorizontal: 18,
        paddingTop: 10,
        overflow: 'hidden',
        boxShadow: '0 -14px 40px rgba(0,0,0,0.7)',
    },
    grab: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', marginBottom: 10 },
    glow: { position: 'absolute', left: 0, right: 0, top: 0, height: 200 },
    topRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
    eyebrow: { fontSize: 8, fontWeight: '800', letterSpacing: 1.6, color: 'rgba(255,255,255,0.5)' },
    title: { fontSize: 17, fontWeight: '800', color: '#FFFFFF', marginTop: 1 },
    saveBtn: {
        width: 32, height: 32, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
        backgroundColor: '#14171C', borderWidth: 1.5,
    },
    saveText: { fontSize: 9.5, fontWeight: '900', letterSpacing: 1.4 },
    closeBtn: {
        width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1D2128',
        borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), inset 0 -3px 0 rgba(0,0,0,0.35), 0 4px 8px rgba(0,0,0,0.6)',
    },
    body: { flexGrow: 1, gap: 10 },
    statRow: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, borderRadius: 16, backgroundColor: '#0A0B0E', paddingHorizontal: 9, paddingVertical: 8, boxShadow: SUNK },
    statLabel: { fontSize: 7, fontWeight: '800', letterSpacing: 1.2, color: 'rgba(255,255,255,0.5)', marginBottom: 2 },
    statValue: { fontSize: 16, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
    statNote: { fontSize: 9, fontWeight: '700', color: 'rgba(255,255,255,0.5)', marginTop: 1 },
    orbRow: { flexDirection: 'row', paddingVertical: 2 },
    orbCell: { flex: 1, alignItems: 'center' },
    orb: { width: ORB, height: ORB, borderRadius: ORB / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#12151A', boxShadow: SUNK },
    orbFill: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    orbNum: { fontSize: 13, fontWeight: '800', color: '#6A6D78' },
    rateLabel: { textAlign: 'center', fontSize: 12, fontWeight: '800', marginTop: 6 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14, backgroundColor: '#171A20', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
    chipOn: { backgroundColor: '#FFFFFF' },
    chipText: { fontSize: 10.5, fontWeight: '800', color: 'rgba(255,255,255,0.65)' },
    recap: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: '#0A0B0E', boxShadow: SUNK },
    recapDot: { width: 8, height: 8, borderRadius: 4 },
    recapText: { flex: 1, fontSize: 11, fontWeight: '800', color: 'rgba(255,255,255,0.75)' },
    tabs: { flexDirection: 'row', padding: 3, borderRadius: 16, backgroundColor: '#0A0B0E', gap: 3, boxShadow: SUNK },
    tab: { flex: 1, paddingVertical: 7, borderRadius: 13, alignItems: 'center' },
    tabText: { fontSize: 8, fontWeight: '900', letterSpacing: 0.5, color: '#6A6D78' },
    pane: { flex: 1, minHeight: 180, borderRadius: 18, backgroundColor: '#0A0B0E', paddingHorizontal: 13, paddingVertical: 10, gap: 3, boxShadow: SUNK },
    paneLabel: { fontSize: 8, fontWeight: '800', letterSpacing: 1.5 },
    paneQ: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF', lineHeight: 17 },
    paneHint: { fontSize: 9.5, color: 'rgba(255,255,255,0.5)', lineHeight: 13 },
    paneInput: { flex: 1, marginTop: 4, fontSize: 14, lineHeight: 21, color: '#FFFFFF', padding: 0 },
    topRowItem: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 2, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.12)' },
    topNum: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#22252C', alignItems: 'center', justifyContent: 'center' },
    topNumText: { fontSize: 8.5, fontWeight: '800', color: '#8B8D96' },
    topInput: { flex: 1, fontSize: 14, fontWeight: '600', color: '#FFFFFF', paddingVertical: 8 },
    confirmWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, backgroundColor: 'rgba(5,6,8,0.8)' },
    confirmCard: { width: '100%', borderRadius: 22, backgroundColor: '#14171B', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', padding: 18, gap: 6, boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 16px 36px rgba(0,0,0,0.8)' },
    confirmTitle: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
    confirmSub: { fontSize: 11.5, color: 'rgba(255,255,255,0.55)', lineHeight: 16 },
    confirmRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
    confirmBtn: { flex: 1, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
    confirmKeep: { backgroundColor: '#1D2128', borderColor: 'rgba(255,255,255,0.08)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), inset 0 -3px 0 rgba(0,0,0,0.35)' },
    confirmKeepText: { fontSize: 10, fontWeight: '900', letterSpacing: 1.2, color: '#FFFFFF' },
    confirmDiscard: { backgroundColor: '#3A1714', borderColor: 'rgba(255,111,97,0.5)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), inset 0 -3px 0 rgba(0,0,0,0.35)' },
    confirmDiscardText: { fontSize: 10, fontWeight: '900', letterSpacing: 1.2, color: '#FF8A7D' },
    closed: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: 'rgba(5,6,8,0.94)' },
    closedRing: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: '#7EE08A', backgroundColor: '#0E1014', boxShadow: '0 0 30px rgba(126,224,138,0.35)' },
    closedTitle: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
    closedSub: { fontSize: 11, color: 'rgba(255,255,255,0.55)', textAlign: 'center', maxWidth: 230, lineHeight: 16 },
});
