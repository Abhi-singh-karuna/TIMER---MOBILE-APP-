import React, { useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Animated, useWindowDimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Habit, habitColor } from '../../../constants/data';

export type SlideAddKind = 'subtask' | 'note' | 'expense';

interface SlideAddPopupProps {
    visible: boolean;
    /** Screen point beside the selection: the popup's left edge and its vertical centre. */
    position: { x: number; y: number };
    /** e.g. "22:30 – 22:40 · 10m" */
    title: string;
    mode: 'type' | 'habit' | 'task';
    tasks: { id: number; title: string; color?: string }[];
    onPickTask: (taskId: number) => void;
    canJournal: boolean;
    habits: Habit[];
    onPick: (kind: SlideAddKind) => void;
    onOpenHabits: () => void;
    onPickHabit: (habit: Habit) => void;
    onBack: () => void;
    onClose: () => void;
}

const ROW_H = 36;

/** What to add at the selected time: same card as the subtask status popup. */
export default function SlideAddPopup({ visible, position, title, mode, tasks, onPickTask, canJournal, habits, onPick, onOpenHabits, onPickHabit, onBack, onClose }: SlideAddPopupProps) {
    const { width: screenWidth, height: screenHeight } = useWindowDimensions();
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const scaleAnim = useRef(new Animated.Value(0.8)).current;

    useEffect(() => {
        if (visible) {
            Animated.parallel([
                Animated.timing(fadeAnim, { toValue: 1, duration: 150, useNativeDriver: true }),
                Animated.spring(scaleAnim, { toValue: 1, friction: 8, tension: 100, useNativeDriver: true }),
            ]).start();
        } else {
            fadeAnim.setValue(0);
            scaleAnim.setValue(0.8);
        }
    }, [visible, fadeAnim, scaleAnim]);

    if (!visible) return null;

    const rows = mode === 'type' ? 1 + (canJournal ? 2 : 0) + (habits.length > 0 ? 1 : 0) : 1 + (mode === 'task' ? tasks.length : habits.length);
    const width = 176;
    const HEAD_H = 26;
    const height = rows * ROW_H + (rows - 1) * 2 + 12 + HEAD_H;
    const pad = 12;
    // opens right beside the selected time, centred on it
    let left = position.x;
    let top = position.y - height / 2;
    if (left + width > screenWidth - pad) left = screenWidth - width - pad;
    if (left < pad) left = pad;
    if (top < pad) top = pad;
    if (top + height > screenHeight - pad) top = screenHeight - height - pad;

    const tap = (fn: () => void) => () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); fn(); };
    const row = (key: string, color: string, icon: string, label: string, onPress: () => void, plain = false) => (
        <TouchableOpacity key={key} style={styles.option} activeOpacity={0.7} onPress={tap(onPress)}>
            <View style={styles.socket}>
                <View style={[styles.dome, { backgroundColor: color }]}>
                    <MaterialIcons name={icon as any} size={11} color="#0A0C10" />
                </View>
            </View>
            <Text style={[styles.optionText, plain && { color: 'rgba(255,255,255,0.7)' }]} numberOfLines={1}>{label}</Text>
        </TouchableOpacity>
    );

    return (
        <Modal visible transparent animationType="none" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']} statusBarTranslucent>
            <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
                <Animated.View style={[styles.popup, { left, top, width, opacity: fadeAnim, transform: [{ scale: scaleAnim }] }]}>
                    <Text style={styles.title} numberOfLines={1}>{title}</Text>
                    {mode === 'type' ? (
                        <>
                            {row('subtask', '#FFFFFF', 'add-task', 'Subtask', () => onPick('subtask'))}
                            {canJournal && row('note', '#9CC2FF', 'sticky-note-2', 'Note', () => onPick('note'))}
                            {canJournal && row('expense', '#FFD54F', 'payments', 'Expense', () => onPick('expense'))}
                            {habits.length > 0 && row('habit', '#7BE18A', 'check', 'Habit', onOpenHabits)}
                        </>
                    ) : mode === 'task' ? (
                        <>
                            {row('back', '#9AA1AE', 'arrow-back', 'Add to', onBack, true)}
                            {tasks.map(t => row(`t${t.id}`, t.color || '#9AA1AE', 'add', t.title, () => onPickTask(t.id)))}
                        </>
                    ) : (
                        <>
                            {row('back', '#9AA1AE', 'arrow-back', 'Habit', onBack, true)}
                            {habits.map(h => row(`h${h.id}`, habitColor(h), h.icon, h.name, () => onPickHabit(h)))}
                        </>
                    )}
                </Animated.View>
            </TouchableOpacity>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
    popup: {
        position: 'absolute',
        padding: 6,
        gap: 2,
        borderRadius: 18,
        backgroundColor: '#14171B',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.07)',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.7,
        shadowRadius: 18,
        elevation: 24,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), inset 0 -2px 0 rgba(0,0,0,0.35)',
    },
    option: { flexDirection: 'row', alignItems: 'center', height: ROW_H, paddingHorizontal: 6, borderRadius: 14, gap: 8 },
    socket: {
        width: 22,
        height: 22,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.4)',
        boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.65), 0 1px 0 rgba(255,255,255,0.08)',
    },
    dome: {
        width: 17,
        height: 17,
        borderRadius: 8.5,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.6), inset 0 -2px 0 rgba(0,0,0,0.25), 0 2px 3px rgba(0,0,0,0.55)',
    },
    title: { height: 26, paddingHorizontal: 6, paddingTop: 5, fontSize: 11, fontWeight: '800', letterSpacing: 0.4, color: 'rgba(255,255,255,0.55)', fontVariant: ['tabular-nums'] },
    optionText: { flex: 1, fontSize: 11.5, fontWeight: '800', letterSpacing: 0.2, color: '#FFFFFF' },
});
