import React, { useCallback, useMemo, useRef, useState } from 'react';
import Slider from '@react-native-community/slider';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Pressable } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, runOnJS, useAnimatedStyle } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Habit, HabitLog, HABIT_ICONS, HABIT_COLORS, habitColor } from '../../../constants/data';

interface HabitPanelProps {
    visible: boolean;
    onClose: () => void;
    habits: Habit[];
    /** Ticks of the current logical day only. */
    todayLogs: HabitLog[];
    /** Which day the panel logs to, e.g. TODAY or FRI · 6 NOV. */
    dayLabel?: string;
    /** Distance from the screen bottom / right edge to the panel (above the floating buttons). */
    bottom: number;
    right: number;
    onTick: (habitId: number) => void;
    onAdd: (name: string, icon: string, color: string) => void;
    onUpdate: (habit: Habit) => void;
    onDelete: (id: number) => void;
    keyboardHeight?: number;
    /** Hold a habit and drag it onto the planner's time rail to log it at a past time (portrait). */
    drag?: {
        x: SharedValue<number>;
        y: SharedValue<number>;
        on: SharedValue<number>;
        onStart: (habit: Habit) => void;
        onEnd: (habit: Habit, pageX: number, pageY: number) => void;
    };
}

const HOLD_MS = 300;
const SUNK = 'inset 0 3px 8px rgba(0,0,0,0.95), inset 0 -1px 0 rgba(255,255,255,0.07)';
const WHITE_DOME = '0 5px 12px rgba(255,255,255,0.14), inset 0 2px 0 #FFFFFF, inset 0 -3px 5px rgba(0,0,0,0.22)';
const DOME = 'inset 0 1px 0 rgba(255,255,255,0.14), inset 0 -2px 0 rgba(0,0,0,0.35), 0 3px 6px rgba(0,0,0,0.55)';

/** Hue (0-360) to a vibrant hex, the same look as the colour sliders in Settings. */
const hueToHex = (h: number) => {
    const s = 0.85, v = 0.95;
    const hn = (((h % 360) + 360) % 360) / 360;
    const i = Math.floor(hn * 6), f = hn * 6 - i;
    const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
    const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
    const x = (n: number) => Math.round(n * 255).toString(16).padStart(2, '0');
    return `#${x(r)}${x(g)}${x(b)}`.toUpperCase();
};
const hexToHue = (hex: string) => {
    const n = parseInt(hex.replace('#', ''), 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (d === 0) return 0;
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
    return h < 0 ? h + 360 : h;
};

const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

interface HabitRowProps {
    habit: Habit;
    sub: string;
    editing: boolean;
    drag?: HabitPanelProps['drag'];
    onTick: () => void;
    onEdit: () => void;
    onDelete: () => void;
    onArm: (h: Habit) => void;
    onRelease: (h: Habit, x: number, y: number) => void;
}

function HabitRow({ habit, sub, editing, drag, onTick, onEdit, onDelete, onArm, onRelease }: HabitRowProps) {
    const cb = useRef({ onArm, onRelease, habit });
    cb.current = { onArm, onRelease, habit };
    const arm = useCallback(() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        cb.current.onArm(cb.current.habit);
    }, []);
    const release = useCallback((x: number, y: number) => cb.current.onRelease(cb.current.habit, x, y), []);
    const dx = drag?.x, dy = drag?.y, don = drag?.on;
    const pan = useMemo(() => Gesture.Pan()
        .enabled(!!drag && !editing)
        .activateAfterLongPress(HOLD_MS)
        .onStart((e) => {
            'worklet';
            if (!dx || !dy || !don) return;
            dx.value = e.absoluteX;
            dy.value = e.absoluteY;
            don.value = 1;
            runOnJS(arm)();
        })
        .onUpdate((e) => {
            'worklet';
            if (!dx || !dy) return;
            dx.value = e.absoluteX;
            dy.value = e.absoluteY;
        })
        .onFinalize((e) => {
            'worklet';
            if (don && don.value === 1) {
                don.value = 0;
                runOnJS(release)(e.absoluteX, e.absoluteY);
            }
        }), [dx, dy, don, arm, release, drag, editing]);
    const color = habitColor(habit);

    return (
        <GestureDetector gesture={pan}>
            <View>
                <TouchableOpacity style={styles.row} activeOpacity={0.8} onPress={editing ? onEdit : onTick}>
                    <View style={styles.socket}>
                        <View style={[styles.dome, { backgroundColor: color }]}>
                            <MaterialIcons name={habit.icon as any} size={11} color="#0A0C10" />
                        </View>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.rowTitle} numberOfLines={1}>{habit.name}</Text>
                        <Text style={styles.rowSub}>{sub}</Text>
                    </View>
                    {editing ? (
                        <TouchableOpacity hitSlop={8} activeOpacity={0.6} style={styles.rowAction} onPress={onDelete}>
                            <MaterialIcons name="close" size={12} color="rgba(255,255,255,0.6)" />
                        </TouchableOpacity>
                    ) : (
                        <TouchableOpacity
                            hitSlop={6}
                            activeOpacity={0.8}
                            style={[styles.rowAction, { backgroundColor: color }]}
                            onPress={onTick}
                        >
                            <MaterialIcons name="check" size={13} color="#0A0C10" />
                        </TouchableOpacity>
                    )}
                </TouchableOpacity>
            </View>
        </GestureDetector>
    );
}

/** The habit popup, styled like the idea popup. A tick lands on the planner's time rail at the current minute; hold and drag logs it earlier. */
export function HabitPanel({ visible, onClose, habits, todayLogs, dayLabel = 'TODAY', bottom, right, onTick, onAdd, onUpdate, onDelete, keyboardHeight = 0, drag }: HabitPanelProps) {
    const [form, setForm] = useState<null | 'new' | number>(null); // 'new', or the id of the habit being edited
    const [name, setName] = useState('');
    const [icon, setIcon] = useState(HABIT_ICONS[0]);
    const [hue, setHue] = useState(() => hexToHue(HABIT_COLORS[0]));
    const color = hueToHex(hue);
    const [editing, setEditing] = useState(false);
    const [dragged, setDragged] = useState<Habit | null>(null);
    const ghostStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (drag?.x.value ?? 0) - 28 }, { translateY: (drag?.y.value ?? 0) - 84 }] }));
    const listRef = useRef<any>(null);

    const close = () => {
        setForm(null);
        setEditing(false);
        setName('');
        onClose();
    };
    const openNew = () => {
        setName('');
        setIcon(HABIT_ICONS[0]);
        setHue(hexToHue(HABIT_COLORS[habits.length % HABIT_COLORS.length]));
        setForm(f => (f === 'new' ? null : 'new'));
    };
    const openEdit = (h: Habit) => {
        setName(h.name);
        setIcon(h.icon);
        setHue(hexToHue(habitColor(h)));
        setForm(h.id);
    };
    const submit = () => {
        const n = name.trim();
        if (!n) return;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        if (form === 'new') onAdd(n, icon, color);
        else if (typeof form === 'number') onUpdate({ id: form, name: n, icon, color });
        setForm(null);
        setName('');
    };
    const lockScroll = (locked: boolean) => {
        (listRef.current as any)?.setNativeProps?.({ scrollEnabled: !locked });
    };

    return (
        <View style={[StyleSheet.absoluteFill, { zIndex: 100 }]} pointerEvents="box-none">
            {visible && (
                <>
                    {!dragged && <Pressable style={styles.dim} onPress={close} />}
                    <Animated.View
                        entering={FadeIn.duration(160)}
                        exiting={FadeOut.duration(120)}
                        style={[styles.cardShadow, { bottom: keyboardHeight > 0 ? keyboardHeight + 8 : bottom, right, width: 300 }, dragged && { opacity: 0 }]}
                    >
                        <View style={styles.cardGlass}>
                            <BlurView intensity={45} tint="dark" style={StyleSheet.absoluteFill} />
                            <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glassTint]} />
                            <LinearGradient
                                pointerEvents="none"
                                colors={['rgba(255,255,255,0.14)', 'rgba(255,255,255,0)']}
                                start={{ x: 0.5, y: 0 }}
                                end={{ x: 0.5, y: 1 }}
                                style={styles.glassSheen}
                            />
                            <View style={styles.cardContent}>
                                <View style={styles.header}>
                                    <View style={styles.socket}>
                                        <View style={[styles.dome, { backgroundColor: '#7BE18A' }]}>
                                            <MaterialIcons name="check-circle" size={12} color="#0A0C10" />
                                        </View>
                                    </View>
                                    <View style={{ flex: 1, minWidth: 0 }}>
                                        <Text style={styles.title}>HABITS</Text>
                                        <Text style={styles.subtitle}>
                                            {habits.length === 0 ? 'Add something to repeat' : drag ? `${dayLabel} · tap to log · hold to drag to a time` : `${dayLabel} · tap to log now`}
                                        </Text>
                                    </View>
                                    <TouchableOpacity
                                        activeOpacity={0.85}
                                        style={styles.newBtn}
                                        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); openNew(); }}
                                    >
                                        <MaterialIcons name={form === 'new' ? 'close' : 'add'} size={12} color="#000000" />
                                        <Text style={styles.newBtnText}>{form === 'new' ? 'DONE' : 'NEW'}</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.closeBtn, editing && { backgroundColor: '#FFFFFF' }]}
                                        onPress={() => { setForm(null); setEditing(e => !e); }}
                                        activeOpacity={0.8}
                                    >
                                        <MaterialIcons name="edit" size={12} color={editing ? '#000000' : 'rgba(255,255,255,0.85)'} />
                                    </TouchableOpacity>
                                    <TouchableOpacity style={styles.closeBtn} onPress={close} activeOpacity={0.8}>
                                        <MaterialIcons name="close" size={12} color="rgba(255,255,255,0.85)" />
                                    </TouchableOpacity>
                                </View>

                                {form !== null && (
                                    <View style={styles.addBox}>
                                        <View style={styles.inputRow}>
                                            <View style={styles.socket}>
                                                <View style={[styles.dome, { backgroundColor: color }]}>
                                                    <MaterialIcons name={icon as any} size={11} color="#0A0C10" />
                                                </View>
                                            </View>
                                            <TextInput
                                                style={styles.input}
                                                placeholder="Habit name"
                                                placeholderTextColor="rgba(255,255,255,0.35)"
                                                value={name}
                                                onChangeText={setName}
                                                onSubmitEditing={submit}
                                                returnKeyType="done"
                                                blurOnSubmit={false}
                                                autoFocus
                                            />
                                            <TouchableOpacity activeOpacity={0.85} style={[styles.saveBtn, !name.trim() && { opacity: 0.4 }]} onPress={submit}>
                                                <MaterialIcons name="check" size={17} color="#000000" />
                                            </TouchableOpacity>
                                        </View>
                                        <Text style={styles.label}>COLOUR</Text>
                                        <View style={styles.sliderWrap}>
                                            <View style={styles.sliderTrack}>
                                                <LinearGradient
                                                    colors={['#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF', '#FF0000']}
                                                    start={{ x: 0, y: 0.5 }}
                                                    end={{ x: 1, y: 0.5 }}
                                                    style={{ flex: 1 }}
                                                />
                                            </View>
                                            <Slider
                                                style={styles.hueSlider}
                                                minimumValue={0}
                                                maximumValue={360}
                                                step={1}
                                                value={hue}
                                                onValueChange={setHue}
                                                minimumTrackTintColor="transparent"
                                                maximumTrackTintColor="transparent"
                                                thumbTintColor={color}
                                            />
                                        </View>
                                        <Text style={styles.label}>ICON</Text>
                                        <View style={styles.chipsRow}>
                                            {HABIT_ICONS.map(ic => (
                                                <TouchableOpacity
                                                    key={ic}
                                                    activeOpacity={0.8}
                                                    onPress={() => { Haptics.selectionAsync(); setIcon(ic); }}
                                                    style={[styles.iconChip, icon === ic && styles.iconChipOn]}
                                                >
                                                    <MaterialIcons name={ic as any} size={14} color={icon === ic ? '#000000' : 'rgba(255,255,255,0.7)'} />
                                                </TouchableOpacity>
                                            ))}
                                        </View>
                                    </View>
                                )}

                                {habits.length > 0 ? (
                                    <ScrollView ref={listRef} style={styles.list} contentContainerStyle={{ gap: 6 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                                        {habits.map(h => {
                                            const mine = todayLogs.filter(l => l.habitId === h.id);
                                            const last = mine.reduce<number | null>((acc, l) => (acc == null || l.timeMinutes > acc ? l.timeMinutes : acc), null);
                                            return (
                                                <HabitRow
                                                    key={h.id}
                                                    habit={h}
                                                    sub={editing ? 'TAP TO CHANGE' : last == null ? dayLabel === 'TODAY' ? 'NOT YET TODAY' : 'NOT LOGGED' : `${mine.length}× ${dayLabel === 'TODAY' ? 'TODAY' : 'THIS DAY'} · LAST ${hhmm(last)}`}
                                                    editing={editing}
                                                    drag={drag}
                                                    onTick={() => onTick(h.id)}
                                                    onEdit={() => openEdit(h)}
                                                    onDelete={() => onDelete(h.id)}
                                                    onArm={(hb) => { lockScroll(true); setDragged(hb); drag?.onStart(hb); }}
                                                    onRelease={(hb, x, y) => { lockScroll(false); setDragged(null); close(); drag?.onEnd(hb, x, y); }}
                                                />
                                            );
                                        })}
                                    </ScrollView>
                                ) : (
                                    form === null && <Text style={styles.empty}>NO HABITS YET</Text>
                                )}
                            </View>
                        </View>
                    </Animated.View>
                </>
            )}
            {dragged && (
                <Animated.View pointerEvents="none" style={[styles.ghost, ghostStyle]}>
                    <View style={[styles.ghostPin, { backgroundColor: habitColor(dragged) }]}>
                        <MaterialIcons name={dragged.icon as any} size={22} color="#0A0C10" />
                    </View>
                </Animated.View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.28)' },
    cardShadow: {
        position: 'absolute',
        borderRadius: 24,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 16 },
        shadowOpacity: 0.55,
        shadowRadius: 18,
        elevation: 24,
    },
    cardGlass: {
        borderRadius: 24,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.14)',
        backgroundColor: 'rgba(20,23,27,0.35)',
    },
    glassTint: { backgroundColor: 'rgba(14,16,20,0.42)' },
    glassSheen: { position: 'absolute', left: 0, right: 0, top: 0, height: 56 },
    cardContent: { padding: 8, gap: 6 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 2 },
    socket: {
        width: 26,
        height: 26,
        borderRadius: 13,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.35)',
        boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.6), 0 1px 0 rgba(255,255,255,0.1)',
    },
    dome: {
        width: 20,
        height: 20,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.6), inset 0 -2px 0 rgba(0,0,0,0.25), 0 2px 3px rgba(0,0,0,0.5)',
    },
    title: { fontSize: 9.5, fontWeight: '800', letterSpacing: 1.6, color: '#FFFFFF' },
    subtitle: { marginTop: 1, fontSize: 8, fontWeight: '600', color: 'rgba(255,255,255,0.6)' },
    newBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 24, paddingLeft: 6, paddingRight: 9, borderRadius: 12, backgroundColor: '#FFFFFF', boxShadow: WHITE_DOME },
    newBtnText: { fontSize: 8, fontWeight: '800', letterSpacing: 1.1, color: '#000000' },
    closeBtn: {
        width: 24,
        height: 24,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,0.08)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
    },
    addBox: { gap: 7, padding: 7, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.3)', boxShadow: SUNK },
    inputRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    input: {
        flex: 1,
        height: 38,
        borderRadius: 12,
        paddingHorizontal: 12,
        fontSize: 13,
        fontWeight: '600',
        color: '#FFFFFF',
        backgroundColor: '#020203',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.06)',
    },
    saveBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', boxShadow: WHITE_DOME },
    label: { fontSize: 7.5, fontWeight: '800', letterSpacing: 1.4, color: 'rgba(255,255,255,0.45)', paddingLeft: 3 },
    chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    sliderWrap: { height: 34, justifyContent: 'center' },
    sliderTrack: { position: 'absolute', left: 12, right: 12, height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: '#050505', boxShadow: SUNK },
    hueSlider: { width: '100%', height: 34 },
    iconChip: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#15171C', boxShadow: DOME },
    iconChipOn: { backgroundColor: '#FFFFFF', boxShadow: WHITE_DOME },
    list: { maxHeight: 260 },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        minHeight: 44,
        paddingLeft: 8,
        paddingRight: 8,
        borderRadius: 14,
        backgroundColor: 'rgba(0,0,0,0.38)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.06)',
        boxShadow: SUNK,
    },
    rowTitle: { fontSize: 12.5, fontWeight: '700', color: '#FFFFFF' },
    rowSub: { marginTop: 1, fontSize: 7.5, fontWeight: '800', letterSpacing: 1, color: 'rgba(255,255,255,0.45)', fontVariant: ['tabular-nums'] },
    rowAction: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.07)' },
    empty: { textAlign: 'center', paddingVertical: 10, fontSize: 8.5, fontWeight: '800', letterSpacing: 1.3, color: 'rgba(255,255,255,0.35)' },
    ghost: { position: 'absolute', left: 0, top: 0, width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
    ghostPin: {
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 2,
        borderColor: 'rgba(255,255,255,0.9)',
        boxShadow: '0 10px 22px rgba(0,0,0,0.75), inset 0 1px 0 rgba(255,255,255,0.4)',
    },
});
