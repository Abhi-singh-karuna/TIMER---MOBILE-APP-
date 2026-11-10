import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Pressable, ScrollView, Keyboard, ActivityIndicator, useWindowDimensions, StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { DayPlan } from '../../../constants/data';
import { JOURNAL_CURRENCY } from '../../../constants/data';

interface DayPlanSheetProps {
    visible: boolean;
    day: string;
    dayLabel: string;
    /** Minutes of subtasks tagged productive that are placed on this day. */
    plannedMinutes: number;
    /** Average daily spend of the last week, shown as a hint for the budget. */
    avgSpendLabel: string;
    initial?: DayPlan;
    keyboardHeight: number;
    topInset: number;
    bottomInset: number;
    /** Sends a priority to the idea tray (due on this day). */
    onAddIdea: (title: string, dueDate: string) => number | void;
    /** Takes a priority back out of the idea tray. */
    onRemoveIdea: (id: number) => void;
    /** May return a promise: the page stays open (with the loader) until it resolves. */
    onSave: (plan: DayPlan) => void | Promise<void>;
    onClose: () => void;
}

const SUN = '#FFB347';
const GOLD = '#FFD54F';
const BUDGETS = [500, 1500, 2000];
const SUNK = 'inset 0 2px 7px rgba(0,0,0,0.9), 0 1px 0 rgba(255,255,255,0.05)';

const fmtHours = (m: number) => {
    const h = Math.floor(m / 60);
    const mm = Math.round(m % 60);
    return h ? (mm ? `${h}h ${mm}m` : `${h}h`) : `${mm}m`;
};
const fmtMoney = (n: number) => n.toLocaleString('en-US');

export default function DayPlanSheet({ visible, day, dayLabel, plannedMinutes, avgSpendLabel, initial, keyboardHeight, topInset, bottomInset, onAddIdea, onRemoveIdea, onSave, onClose }: DayPlanSheetProps) {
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
    const [note, setNote] = useState('');
    const [priorities, setPriorities] = useState<{ text: string; inIdeas: boolean; ideaId?: number }[]>([]);
    const [goal, setGoal] = useState(480);
    const [budget, setBudget] = useState('');
    const [editing, setEditing] = useState(false);
    const [confirmDiscard, setConfirmDiscard] = useState(false);
    const [done, setDone] = useState(false);
    const [saving, setSaving] = useState(false);
    const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    // ideas sent during this session are already in the tray even if the plan is closed without saving
    const [sent, setSent] = useState(0);

    const initialNote = [initial?.intention, initial?.obstacles].filter(Boolean).join('\n\n');

    useEffect(() => {
        if (!visible) return;
        setNote(initialNote);
        const p = initial?.priorities ?? [];
        setPriorities([0].map(i => p[i] ?? { text: '', inIdeas: false }).concat(p.slice(1)));
        setGoal(initial?.goalMinutes ?? 480);
        setBudget(initial?.budget ? String(initial.budget) : '');
        setEditing(false);
        setConfirmDiscard(false);
        setDone(false);
        setSaving(false);
        setSent(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visible, initial]);

    useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

    if (!visible) return null;
    // a slide-up sheet: the planner stays visible above it
    const sheetH = Math.max(320, Math.min(winH * 0.9, winH - topInset - 12) - keyboardHeight);

    const budgetNum = parseInt(budget.replace(/[^0-9]/g, ''), 10) || 0;
    const flag = (p: { text: string; inIdeas: boolean }) => p.text.trim() + (p.inIdeas ? '+' : '');
    const dirty =
        sent > 0 ||
        note.trim() !== initialNote.trim() ||
        goal !== (initial?.goalMinutes ?? 480) ||
        budgetNum !== (initial?.budget ?? 0) ||
        priorities.map(flag).filter(x => x !== '').join('\u0001') !== (initial?.priorities ?? []).map(flag).join('\u0001');

    const requestClose = () => {
        if (done || saving) return;
        if (dirty) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); setConfirmDiscard(true); }
        else onClose();
    };

    closeRef.current = requestClose;

    const save = () => {
        if (done || saving) return;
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
            intention: note.trim(),
            energy: '',
            priorities: priorities.map(p => ({ text: p.text.trim(), inIdeas: p.inIdeas, ideaId: p.ideaId })).filter(p => p.text),
            obstacles: '',
            goalMinutes: goal,
            budget: budgetNum,
            savedAt: Date.now(),
            }));
        } catch (e) {
            console.error('Failed to save plan:', e);
        }
        // keep the loader up until the app has finished updating
        await new Promise<void>(resolve => { requestAnimationFrame(() => setTimeout(resolve, 350)); });
        setSaving(false);
        setDone(true);
        closeTimer.current = setTimeout(onClose, 1200);
    };

    const sendToIdeas = (i: number) => {
        const p = priorities[i];
        if (!p || p.inIdeas || !p.text.trim()) return;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const ideaId = onAddIdea(p.text.trim(), day);
        setSent(n => n + 1);
        setPriorities(priorities.map((x, k) => (k === i ? { ...x, inIdeas: true, ideaId: typeof ideaId === 'number' ? ideaId : undefined } : x)));
    };

    // revoke: take the priority back out of the idea tray and make it editable again
    const revokeIdea = (i: number) => {
        const p = priorities[i];
        if (!p || !p.inIdeas) return;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        if (p.ideaId != null) onRemoveIdea(p.ideaId);
        setSent(n => Math.max(0, n - 1));
        setPriorities(priorities.map((x, k) => (k === i ? { text: x.text, inIdeas: false } : x)));
    };

    const pct = Math.min(100, goal > 0 ? (plannedMinutes / goal) * 100 : 0);

    return (
        <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(160)} style={styles.backdrop}>
            <Pressable style={StyleSheet.absoluteFill} onPress={requestClose} />
            <Animated.View
                entering={SlideInDown.duration(280)}
                exiting={SlideOutDown.duration(200)}
                style={{ height: sheetH, marginBottom: keyboardHeight }}
            >
            <Animated.View style={[styles.sheet, { flex: 1, paddingBottom: keyboardHeight > 0 ? 8 : Math.max(bottomInset, 10) }, dragStyle]}>
            <LinearGradient colors={[`${SUN}40`, `${SUN}00`]} style={styles.glow} pointerEvents="none" />
            <GestureDetector gesture={pan}>
            <View collapsable={false}>
            <View style={styles.grab} />

            <View style={styles.topRow}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.eyebrow}>MORNING PLAN · {dayLabel}</Text>
                    <Text style={styles.title}>Plan your day</Text>
                </View>
                <TouchableOpacity activeOpacity={0.85} style={styles.saveBtn} onPress={save}>
                    <LinearGradient colors={[`${SUN}55`, `${SUN}1A`]} style={StyleSheet.absoluteFill} pointerEvents="none" />
                    <MaterialIcons name="check" size={17} color={SUN} />
                </TouchableOpacity>
                <TouchableOpacity style={styles.closeBtn} activeOpacity={0.7} onPress={requestClose}>
                    <MaterialIcons name="close" size={15} color="#FFFFFF" />
                </TouchableOpacity>
            </View>

            </View>
            </GestureDetector>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                {!editing && (
                    <>
                        <View style={styles.numRow}>
                            <View style={styles.numCard}>
                                <Text style={styles.numLabel}>PRODUCTIVE PLANNED</Text>
                                <Text style={styles.numValue}>
                                    <Text style={{ color: '#5EEA8A' }}>{fmtHours(plannedMinutes)}</Text>
                                    <Text style={styles.numOf}>  of {fmtHours(goal)}</Text>
                                </Text>
                                <View style={styles.bar}><View style={[styles.barFill, { width: `${pct}%` }]} /></View>
                                <View style={styles.stepper}>
                                    <Text style={styles.numLabel}>GOAL</Text>
                                    <View style={{ flexDirection: 'row', gap: 6 }}>
                                        <TouchableOpacity style={styles.stepBtn} activeOpacity={0.7} onPress={() => { Haptics.selectionAsync(); setGoal(Math.max(30, goal - 30)); }}>
                                            <MaterialIcons name="remove" size={12} color="#FFFFFF" />
                                        </TouchableOpacity>
                                        <TouchableOpacity style={styles.stepBtn} activeOpacity={0.7} onPress={() => { Haptics.selectionAsync(); setGoal(Math.min(840, goal + 30)); }}>
                                            <MaterialIcons name="add" size={12} color="#FFFFFF" />
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            </View>
                            <View style={styles.numCard}>
                                <Text style={styles.numLabel}>TODAY'S BUDGET</Text>
                                <View style={styles.budgetRow}>
                                    <Text style={styles.budgetCur}>{JOURNAL_CURRENCY}</Text>
                                    <TextInput
                                        style={styles.budgetInput}
                                        value={budgetNum ? fmtMoney(budgetNum) : ''}
                                        onChangeText={(x) => setBudget(x.replace(/[^0-9]/g, ''))}
                                        placeholder="0"
                                        placeholderTextColor="#5D606B"
                                        keyboardType="number-pad"
                                    />
                                </View>
                                <View style={styles.quick}>
                                    {BUDGETS.map(b => (
                                        <TouchableOpacity key={b} activeOpacity={0.8} style={[styles.quickChip, budgetNum === b && { backgroundColor: GOLD }]} onPress={() => { Haptics.selectionAsync(); setBudget(String(b)); }}>
                                            <Text style={[styles.quickText, budgetNum === b && { color: '#241A00' }]}>{b >= 1000 ? `${b / 1000}k` : b}</Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                                <Text style={styles.avg}>{avgSpendLabel}</Text>
                            </View>
                        </View>

                        <View>
                            <Text style={styles.sectionLabel}>PRIORITIES</Text>
                            {priorities.map((p, i) => (
                                <View key={i} style={[styles.prioRow, p.inIdeas && styles.prioRowAdded]}>
                                    <View style={[styles.prioNum, p.inIdeas && { backgroundColor: GOLD }]}><Text style={[styles.prioNumText, p.inIdeas && { color: '#241A00' }]}>{i + 1}</Text></View>
                                    <TextInput
                                        style={styles.prioInput}
                                        value={p.text}
                                        editable={!p.inIdeas}
                                        onChangeText={(x) => setPriorities(priorities.map((o, k) => (k === i ? { ...o, text: x } : o)))}
                                        placeholder={i === 0 ? 'Most important thing today' : 'Also important'}
                                        placeholderTextColor="#5D606B"
                                        returnKeyType="done"
                                    />
                                    {p.inIdeas && <Text style={styles.inIdeas}>IN IDEAS</Text>}
                                    <TouchableOpacity
                                        style={[styles.plusBtn, p.inIdeas && { backgroundColor: '#3A2F0E' }, !p.text.trim() && !p.inIdeas && { opacity: 0.35 }]}
                                        activeOpacity={0.7}
                                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                        disabled={!p.inIdeas && !p.text.trim()}
                                        onPress={() => (p.inIdeas ? revokeIdea(i) : sendToIdeas(i))}
                                    >
                                        <MaterialIcons name={p.inIdeas ? 'check' : 'add'} size={13} color={GOLD} />
                                    </TouchableOpacity>
                                    {i > 0 && !p.inIdeas && (
                                        <TouchableOpacity hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} activeOpacity={0.7} onPress={() => setPriorities(priorities.filter((_, k) => k !== i))}>
                                            <MaterialIcons name="close" size={14} color="#6A6D78" />
                                        </TouchableOpacity>
                                    )}
                                </View>
                            ))}
                            {priorities.length < 6 && (
                                <TouchableOpacity activeOpacity={0.7} style={styles.addRow} onPress={() => setPriorities([...priorities, { text: '', inIdeas: false }])}>
                                    <Text style={styles.addRowText}>+ Add another</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                    </>
                )}

                <View style={[styles.editor, editing && { minHeight: 320 }]}>
                    <Text style={styles.editorLabel}>YOUR PLAN</Text>
                    <TextInput
                        style={styles.editorInput}
                        multiline
                        value={note}
                        onChangeText={setNote}
                        onFocus={() => setEditing(true)}
                        onBlur={() => setEditing(false)}
                        placeholder="What good shall I do today? What could get in the way, and how will I handle it?"
                        placeholderTextColor="#5D606B"
                        textAlignVertical="top"
                    />
                </View>
            </ScrollView>

            {confirmDiscard && (
                <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={styles.confirmWrap}>
                    <View style={styles.confirmCard}>
                        <Text style={styles.confirmTitle}>Close without saving?</Text>
                        <Text style={styles.confirmSub}>{sent > 0 ? 'Priorities you already sent stay in your Ideas, but the rest of this plan will be lost.' : 'What you wrote in this plan will be lost.'}</Text>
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
                <Animated.View entering={FadeIn.duration(120)} style={styles.done}>
                    <ActivityIndicator size="large" color={SUN} />
                    <Text style={styles.doneTitle}>Saving…</Text>
                </Animated.View>
            )}

            {done && (
                <Animated.View entering={FadeIn.duration(300)} style={styles.done}>
                    <View style={styles.doneRing}><MaterialIcons name="wb-sunny" size={38} color={SUN} /></View>
                    <Text style={styles.doneTitle}>Day planned</Text>
                    <Text style={styles.doneSub}>Your plan is saved. Go and do some good.</Text>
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
        backgroundColor: '#14171C', borderWidth: 1.5, borderColor: `${SUN}77`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -3px 0 rgba(0,0,0,0.35), 0 0 16px ${SUN}33, 0 6px 12px rgba(0,0,0,0.6)`,
    },
    saveText: { fontSize: 9.5, fontWeight: '900', letterSpacing: 1.4, color: SUN },
    closeBtn: {
        width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1D2128',
        borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), inset 0 -3px 0 rgba(0,0,0,0.35), 0 4px 8px rgba(0,0,0,0.6)',
    },
    body: { flexGrow: 1, gap: 10 },
    numRow: { flexDirection: 'row', gap: 8 },
    numCard: { flex: 1, borderRadius: 16, backgroundColor: '#0A0B0E', paddingHorizontal: 9, paddingVertical: 8, gap: 5, boxShadow: SUNK },
    numLabel: { fontSize: 7, fontWeight: '800', letterSpacing: 1.2, color: 'rgba(255,255,255,0.5)' },
    numValue: { fontSize: 16, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
    numOf: { fontSize: 9.5, fontWeight: '700', color: 'rgba(255,255,255,0.5)' },
    bar: { height: 5, borderRadius: 3, backgroundColor: '#050507', overflow: 'hidden' },
    barFill: { height: 5, borderRadius: 3, backgroundColor: '#5EEA8A' },
    stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    stepBtn: {
        width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1D2128',
        borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), 0 3px 6px rgba(0,0,0,0.6)',
    },
    budgetRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    budgetCur: { fontSize: 16, fontWeight: '900', color: GOLD },
    budgetInput: { flex: 1, fontSize: 16, fontWeight: '900', color: '#FFFFFF', padding: 0, fontVariant: ['tabular-nums'] },
    quick: { flexDirection: 'row', gap: 4 },
    quickChip: { flex: 1, alignItems: 'center', paddingVertical: 3, borderRadius: 9, backgroundColor: '#171A20' },
    quickText: { fontSize: 9, fontWeight: '800', color: 'rgba(255,255,255,0.65)' },
    avg: { fontSize: 9, color: 'rgba(255,255,255,0.5)', lineHeight: 12 },
    sectionLabel: { fontSize: 8, fontWeight: '800', letterSpacing: 1.5, color: GOLD, marginBottom: 2, marginLeft: 2 },
    prioRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 2, paddingVertical: 2, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.12)' },
    prioRowAdded: { borderBottomColor: 'rgba(255,213,79,0.5)' },
    prioNum: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#22252C', alignItems: 'center', justifyContent: 'center' },
    prioNumText: { fontSize: 8.5, fontWeight: '800', color: '#8B8D96' },
    prioInput: { flex: 1, fontSize: 14, fontWeight: '600', color: '#FFFFFF', paddingVertical: 7 },
    inIdeas: { fontSize: 8, fontWeight: '900', letterSpacing: 1, color: GOLD },
    plusBtn: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,213,79,0.4)' },
    addRow: { paddingVertical: 7, paddingHorizontal: 2, alignSelf: 'flex-start' },
    addRowText: { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.55)' },
    editor: { flex: 1, minHeight: 180, borderRadius: 18, backgroundColor: '#0A0B0E', paddingHorizontal: 13, paddingVertical: 10, gap: 4, boxShadow: SUNK },
    editorLabel: { fontSize: 8, fontWeight: '800', letterSpacing: 1.5, color: SUN },
    editorInput: { flex: 1, fontSize: 14, lineHeight: 21, color: '#FFFFFF', padding: 0 },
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
    done: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: 'rgba(5,6,8,0.94)' },
    doneRing: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: SUN, backgroundColor: '#0E1014', boxShadow: `0 0 30px ${SUN}55` },
    doneTitle: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
    doneSub: { fontSize: 11, color: 'rgba(255,255,255,0.55)', textAlign: 'center', maxWidth: 230, lineHeight: 16 },
});
