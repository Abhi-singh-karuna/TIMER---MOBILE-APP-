import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeOut, FadeInLeft } from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { JOURNAL_CURRENCY } from '../../../constants/data';
import type { JournalSubtask } from './JournalSheet';

export interface EntryDraft {
    id?: number;
    createdAt?: number;
    type: 'note' | 'expense';
    text: string;
    amount: string;
    /** Clock minutes from midnight. */
    time: number;
    link: { taskId: number; stageId: number } | null;
}

interface EntryBubbleProps {
    draft: EntryDraft;
    /** Screen y of the time this entry belongs to (the bubble points at it from the rail). */
    anchorY: number;
    /** Screen x where the bubble starts (just right of the rail). */
    left: number;
    keyboardHeight: number;
    topInset: number;
    subtasks: JournalSubtask[];
    onChange: (d: EntryDraft) => void;
    onSave: () => void;
    onClose: () => void;
}

const NOTE_COLOR = '#9CC2FF';
const MONEY_COLOR = '#FFD54F';
const hhmm = (m: number) => {
    const v = ((Math.round(m) % 1440) + 1440) % 1440;
    return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
};

/** Adds or edits a note / expense: one small bubble beside the rail with a pointer at its time. The mark itself shows live on the rail while you type. */
export default function EntryBubble({ draft, anchorY, left, keyboardHeight, topInset, subtasks, onChange, onSave, onClose }: EntryBubbleProps) {
    const { height: winH } = useWindowDimensions();
    const [h, setH] = useState(140);
    const [picking, setPicking] = useState(false);
    const isExpense = draft.type === 'expense';
    const isEdit = draft.id !== undefined;
    const set = (p: Partial<EntryDraft>) => onChange({ ...draft, ...p });
    const valid = isExpense ? parseFloat(draft.amount) > 0 && draft.text.trim().length > 0 : draft.text.trim().length > 0;
    const step = (d: number) => { Haptics.selectionAsync(); set({ time: (((Math.round(draft.time) + d) % 1440) + 1440) % 1440 }); };

    const bottomLimit = winH - keyboardHeight - 10;
    const minTop = topInset + 12;
    const top = Math.max(minTop, Math.min(anchorY - h / 2, bottomLimit - h));
    const tailY = Math.max(18, Math.min(anchorY - top - 7, h - 32));
    const accent = isExpense ? MONEY_COLOR : NOTE_COLOR;
    const link = draft.link ? subtasks.find(x => x.taskId === draft.link!.taskId && x.stageId === draft.link!.stageId) : null;

    return (
        <View style={[StyleSheet.absoluteFill, { zIndex: 120 }]} pointerEvents="box-none">
            <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={bubbleStyles.dim}>
                <BlurView intensity={18} tint="dark" style={StyleSheet.absoluteFill} />
                <Pressable style={{ flex: 1 }} onPress={onClose} />
            </Animated.View>
            <Animated.View
                entering={FadeInLeft.springify().damping(20).stiffness(260)}
                exiting={FadeOut.duration(120)}
                onLayout={(e) => setH(e.nativeEvent.layout.height)}
                style={[bubbleStyles.bubble, { left, top, boxShadow: `${BUBBLE_SHADOW}, 0 0 34px ${accent}26` }]}
            >
                <View style={[bubbleStyles.tail, { top: tailY }]} />
                {picking ? (
                    <>
                        <View style={bubbleStyles.row}>
                            <TouchableOpacity style={bubbleStyles.round} activeOpacity={0.8} onPress={() => setPicking(false)}>
                                <MaterialIcons name="arrow-back" size={16} color="#FFFFFF" />
                            </TouchableOpacity>
                            <Text style={bubbleStyles.meta}>Link to a subtask</Text>
                        </View>
                        <ScrollView style={{ maxHeight: 176 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 4 }}>
                            <TouchableOpacity style={[bubbleStyles.linkRow, !draft.link && bubbleStyles.linkRowOn]} activeOpacity={0.8} onPress={() => { Haptics.selectionAsync(); set({ link: null }); setPicking(false); }}>
                                <Text style={[bubbleStyles.linkText, !draft.link && { color: '#000000' }]}>No subtask</Text>
                            </TouchableOpacity>
                            {subtasks.map(sb => {
                                const on = !!draft.link && draft.link.taskId === sb.taskId && draft.link.stageId === sb.stageId;
                                return (
                                    <TouchableOpacity key={`${sb.taskId}:${sb.stageId}`} style={[bubbleStyles.linkRow, on && bubbleStyles.linkRowOn]} activeOpacity={0.8} onPress={() => { Haptics.selectionAsync(); set({ link: { taskId: sb.taskId, stageId: sb.stageId } }); setPicking(false); }}>
                                        <Text style={[bubbleStyles.linkText, on && { color: '#000000' }]} numberOfLines={1}>{sb.text}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    </>
                ) : (
                    <>
                        {isExpense ? (
                            <>
                                <View style={[bubbleStyles.well, bubbleStyles.amountRow]}>
                                    <Text style={bubbleStyles.cur}>{JOURNAL_CURRENCY}</Text>
                                    <TextInput
                                        style={bubbleStyles.amount}
                                        value={draft.amount}
                                        onChangeText={(v) => set({ amount: v.replace(/[^0-9.]/g, '') })}
                                        placeholder="0"
                                        placeholderTextColor="rgba(255,255,255,0.25)"
                                        keyboardType="decimal-pad"
                                        autoFocus={!isEdit}
                                    />
                                </View>
                                <TextInput
                                    style={[bubbleStyles.line, bubbleStyles.well]}
                                    value={draft.text}
                                    onChangeText={(v) => set({ text: v })}
                                    placeholder="What was it for"
                                    placeholderTextColor="rgba(255,255,255,0.35)"
                                />
                            </>
                        ) : (
                            <TextInput
                                style={[bubbleStyles.line, bubbleStyles.well, bubbleStyles.note]}
                                value={draft.text}
                                onChangeText={(v) => set({ text: v })}
                                placeholder="Write a note"
                                placeholderTextColor="rgba(255,255,255,0.35)"
                                multiline
                                autoFocus={!isEdit}
                            />
                        )}
                        <View style={bubbleStyles.row}>
                            <View style={bubbleStyles.timeBox}>
                                <TouchableOpacity hitSlop={8} onPress={() => step(-1)}><MaterialIcons name="chevron-left" size={15} color="rgba(255,255,255,0.6)" /></TouchableOpacity>
                                <Text style={[bubbleStyles.time, { color: isExpense ? MONEY_COLOR : NOTE_COLOR }]}>{hhmm(draft.time)}</Text>
                                <TouchableOpacity hitSlop={8} onPress={() => step(1)}><MaterialIcons name="chevron-right" size={15} color="rgba(255,255,255,0.6)" /></TouchableOpacity>
                            </View>
                            <TouchableOpacity style={bubbleStyles.linkBtn} activeOpacity={0.8} onPress={() => { Haptics.selectionAsync(); setPicking(true); }}>
                                <MaterialIcons name={link ? 'link' : 'add'} size={12} color={link ? NOTE_COLOR : 'rgba(255,255,255,0.55)'} />
                                <Text style={[bubbleStyles.meta, link && { color: NOTE_COLOR }]} numberOfLines={1}>{link ? link.text : 'Subtask'}</Text>
                            </TouchableOpacity>
                            <View style={{ flex: 1 }} />
                            <View style={bubbleStyles.sendSocket}>
                                <TouchableOpacity style={[bubbleStyles.send, !valid && { opacity: 0.35 }]} activeOpacity={0.85} disabled={!valid} onPress={onSave}>
                                    <MaterialIcons name="arrow-upward" size={16} color="#000000" />
                                </TouchableOpacity>
                            </View>
                        </View>
                    </>
                )}
            </Animated.View>
        </View>
    );
}

export const BUBBLE_SHADOW = 'inset 0 1px 0 rgba(255,255,255,0.1), inset 0 -2px 0 rgba(0,0,0,0.35), 0 18px 36px rgba(0,0,0,0.8)';
const SUNK = 'inset 0 3px 8px rgba(0,0,0,0.95), 0 1px 0 rgba(255,255,255,0.06)';
const DOME = 'inset 0 1px 0 rgba(255,255,255,0.14), inset 0 -3px 0 rgba(0,0,0,0.35), 0 4px 8px rgba(0,0,0,0.5)';
const WHITE_DOME = '0 5px 12px rgba(255,255,255,0.16), inset 0 2px 0 #FFFFFF, inset 0 -3px 5px rgba(0,0,0,0.22)';

export const bubbleStyles = StyleSheet.create({
    dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.32)' },
    well: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 13, backgroundColor: '#020203', borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)', boxShadow: SUNK },
    sendSocket: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.4)', boxShadow: 'inset 0 2px 5px rgba(0,0,0,0.75), 0 1px 0 rgba(255,255,255,0.08)' },
    bubble: {
        position: 'absolute',
        right: 12,
        padding: 9,
        gap: 7,
        borderRadius: 18,
        backgroundColor: '#14171B',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
    },
    tail: {
        position: 'absolute',
        left: -7,
        width: 14,
        height: 14,
        backgroundColor: '#14171B',
        borderLeftWidth: 1,
        borderBottomWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        transform: [{ rotate: '45deg' }],
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    line: { fontSize: 14, fontWeight: '500', color: '#FFFFFF', padding: 0, minHeight: 22 },
    note: { minHeight: 44, maxHeight: 120, textAlignVertical: 'top' },
    amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
    cur: { fontSize: 17, fontWeight: '700', color: MONEY_COLOR, opacity: 0.7 },
    amount: { flex: 1, fontSize: 24, fontWeight: '800', color: MONEY_COLOR, padding: 0, fontVariant: ['tabular-nums'] },
    timeBox: { flexDirection: 'row', alignItems: 'center', gap: 0, height: 26, paddingHorizontal: 3, borderRadius: 13, backgroundColor: '#0B0C0F', boxShadow: SUNK },
    time: { fontSize: 11.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
    linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 100, height: 26, paddingHorizontal: 9, borderRadius: 13, backgroundColor: '#1D2128', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', boxShadow: DOME },
    meta: { fontSize: 10.5, fontWeight: '700', color: 'rgba(255,255,255,0.6)', flexShrink: 1 },
    send: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', boxShadow: WHITE_DOME },
    round: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1D2128', boxShadow: DOME },
    linkRow: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#0B0C0F', boxShadow: SUNK },
    linkRowOn: { backgroundColor: '#FFFFFF', boxShadow: WHITE_DOME },
    linkText: { fontSize: 13, fontWeight: '600', color: '#FFFFFF' },
});
