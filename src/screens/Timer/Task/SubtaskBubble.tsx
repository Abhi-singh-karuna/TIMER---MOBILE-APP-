import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeOut, FadeInLeft } from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { bubbleStyles as styles, BUBBLE_SHADOW } from './EntryBubble';

interface SubtaskBubbleProps {
    /** Screen y of the start time (the bubble points at it from the rail). */
    anchorY: number;
    /** Screen x where the bubble starts (just right of the rail). */
    left: number;
    keyboardHeight: number;
    topInset: number;
    tasks: { id: number; title: string; color?: string }[];
    initialTaskId: number;
    /** Clock minutes from midnight. */
    initialTime: number;
    onSave: (taskId: number, name: string, startTimeMinutes: number) => void;
    onClose: () => void;
}

const hhmm = (m: number) => {
    const v = ((Math.round(m) % 1440) + 1440) % 1440;
    return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
};

/** Adds a subtask from the timeline: the same bubble as notes and expenses, with the name, the start time and the task. */
export default function SubtaskBubble({ anchorY, left, keyboardHeight, topInset, tasks, initialTaskId, initialTime, onSave, onClose }: SubtaskBubbleProps) {
    const { height: winH } = useWindowDimensions();
    const [h, setH] = useState(120);
    const [name, setName] = useState('');
    const [time, setTime] = useState(initialTime);
    const [taskId, setTaskId] = useState(initialTaskId);
    const [picking, setPicking] = useState(false);
    const task = tasks.find(t => t.id === taskId) ?? tasks[0];
    const valid = name.trim().length > 0 && !!task;
    const step = (d: number) => { Haptics.selectionAsync(); setTime(t => (((Math.round(t) + d) % 1440) + 1440) % 1440); };

    const bottomLimit = winH - keyboardHeight - 10;
    const top = Math.max(topInset + 12, Math.min(anchorY - h / 2, bottomLimit - h));
    const tailY = Math.max(18, Math.min(anchorY - top - 7, h - 32));

    return (
        <View style={[StyleSheet.absoluteFill, { zIndex: 120 }]} pointerEvents="box-none">
            <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={styles.dim}>
                <BlurView intensity={18} tint="dark" style={StyleSheet.absoluteFill} />
                <Pressable style={{ flex: 1 }} onPress={onClose} />
            </Animated.View>
            <Animated.View
                entering={FadeInLeft.springify().damping(20).stiffness(260)}
                exiting={FadeOut.duration(120)}
                onLayout={(e) => setH(e.nativeEvent.layout.height)}
                style={[styles.bubble, { left, top, boxShadow: `${BUBBLE_SHADOW}, 0 0 34px ${(task?.color || '#FFFFFF')}22` }]}
            >
                <View style={[styles.tail, { top: tailY }]} />
                {picking ? (
                    <>
                        <View style={styles.row}>
                            <TouchableOpacity style={styles.round} activeOpacity={0.8} onPress={() => setPicking(false)}>
                                <MaterialIcons name="arrow-back" size={16} color="#FFFFFF" />
                            </TouchableOpacity>
                            <Text style={styles.meta}>Add to</Text>
                        </View>
                        <ScrollView style={{ maxHeight: 176 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 4 }}>
                            {tasks.map(t => (
                                <TouchableOpacity key={t.id} style={[styles.linkRow, t.id === taskId && styles.linkRowOn, { flexDirection: 'row', alignItems: 'center', gap: 8 }]} activeOpacity={0.8} onPress={() => { Haptics.selectionAsync(); setTaskId(t.id); setPicking(false); }}>
                                    <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: t.color || '#9AA1AE' }} />
                                    <Text style={[styles.linkText, t.id === taskId && { color: '#000000' }, { flex: 1 }]} numberOfLines={1}>{t.title}</Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                    </>
                ) : (
                    <>
                        <TextInput
                            style={[styles.line, styles.well]}
                            value={name}
                            onChangeText={setName}
                            placeholder="Subtask name"
                            placeholderTextColor="rgba(255,255,255,0.35)"
                            returnKeyType="done"
                            onSubmitEditing={() => { if (valid) onSave(task.id, name.trim(), time); }}
                            autoFocus
                        />
                        <View style={styles.row}>
                            <View style={styles.timeBox}>
                                <TouchableOpacity hitSlop={8} onPress={() => step(-1)}><MaterialIcons name="chevron-left" size={15} color="rgba(255,255,255,0.6)" /></TouchableOpacity>
                                <Text style={[styles.time, { color: '#FFFFFF' }]}>{hhmm(time)}</Text>
                                <TouchableOpacity hitSlop={8} onPress={() => step(1)}><MaterialIcons name="chevron-right" size={15} color="rgba(255,255,255,0.6)" /></TouchableOpacity>
                            </View>
                            <TouchableOpacity
                                style={[styles.linkBtn, { maxWidth: 140 }]}
                                activeOpacity={0.8}
                                disabled={tasks.length < 2}
                                onPress={() => { Haptics.selectionAsync(); setPicking(true); }}
                            >
                                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: task?.color || '#9AA1AE' }} />
                                <Text style={styles.meta} numberOfLines={1}>{task?.title ?? 'Task'}</Text>
                            </TouchableOpacity>
                            <View style={{ flex: 1 }} />
                            <View style={styles.sendSocket}>
                                <TouchableOpacity style={[styles.send, !valid && { opacity: 0.35 }]} activeOpacity={0.85} disabled={!valid} onPress={() => onSave(task.id, name.trim(), time)}>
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
