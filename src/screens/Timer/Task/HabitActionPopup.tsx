import React, { useRef, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Animated, useWindowDimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

export interface HabitActionItem {
    logId: number;
    name: string;
    icon: string;
    color: string;
    timeMinutes: number;
}

interface HabitActionPopupProps {
    visible: boolean;
    /** Screen position of the tapped pin. */
    position: { x: number; y: number };
    /** One row per habit tick on the tapped pin (a merged pin has several). */
    items: HabitActionItem[];
    onDelete: (logId: number) => void;
    onClose: () => void;
}

const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Same card as the subtask status popup: a row per tick with its habit name, time and a delete button. */
export default function HabitActionPopup({ visible, position, items, onDelete, onClose }: HabitActionPopupProps) {
    const { width: screenWidth, height: screenHeight } = useWindowDimensions();
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const scaleAnim = useRef(new Animated.Value(0.8)).current;
    const [confirmId, setConfirmId] = useState<number | null>(null); // the row asking "delete?"

    useEffect(() => {
        setConfirmId(null);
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

    if (!visible || items.length === 0) return null;

    const popupWidth = 196;
    const popupHeight = items.length * 34 + 12 + (items.length - 1) * 2;
    const pad = 12;
    // opens to the right of the pin (the rail is on the left edge), centred on it
    let left = position.x + 22;
    let top = position.y - popupHeight / 2;
    if (left + popupWidth > screenWidth - pad) left = screenWidth - popupWidth - pad;
    if (top + popupHeight > screenHeight - pad) top = screenHeight - popupHeight - pad;
    if (top < pad) top = pad;

    return (
        <Modal visible transparent animationType="none" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']} statusBarTranslucent>
            <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
                <Animated.View style={[styles.popup, { left, top, width: popupWidth, opacity: fadeAnim, transform: [{ scale: scaleAnim }] }]}>
                    {items.map(it => confirmId === it.logId ? (
                        <View key={it.logId} style={[styles.option, styles.optionConfirm]}>
                            <Text style={styles.confirmText} numberOfLines={1}>Delete?</Text>
                            <TouchableOpacity
                                hitSlop={8}
                                activeOpacity={0.7}
                                style={styles.del}
                                onPress={() => { Haptics.selectionAsync(); setConfirmId(null); }}
                            >
                                <MaterialIcons name="close" size={13} color="rgba(255,255,255,0.7)" />
                            </TouchableOpacity>
                            <TouchableOpacity
                                hitSlop={8}
                                activeOpacity={0.7}
                                style={[styles.del, styles.delYes]}
                                onPress={() => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); setConfirmId(null); onDelete(it.logId); }}
                            >
                                <MaterialIcons name="check" size={13} color="#0A0C10" />
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <View key={it.logId} style={styles.option}>
                            <View style={styles.socket}>
                                <View style={[styles.dome, { backgroundColor: it.color }]}>
                                    <MaterialIcons name={it.icon as any} size={11} color="#0A0C10" />
                                </View>
                            </View>
                            <Text style={styles.name} numberOfLines={1}>{it.name}</Text>
                            <Text style={styles.time}>{hhmm(it.timeMinutes)}</Text>
                            <TouchableOpacity
                                hitSlop={8}
                                activeOpacity={0.7}
                                style={styles.del}
                                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setConfirmId(it.logId); }}
                            >
                                <MaterialIcons name="delete-outline" size={13} color="#FF8A8A" />
                            </TouchableOpacity>
                        </View>
                    ))}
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
    option: { flexDirection: 'row', alignItems: 'center', height: 34, paddingHorizontal: 6, borderRadius: 14, gap: 8 },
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
    optionConfirm: { backgroundColor: '#1D2128', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1), inset 0 -2px 0 rgba(0,0,0,0.3)' },
    confirmText: { flex: 1, fontSize: 11.5, fontWeight: '800', color: '#FF8A8A' },
    delYes: { backgroundColor: '#FF8A8A', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.5), 0 2px 3px rgba(0,0,0,0.55)' },
    name: { flex: 1, fontSize: 11.5, fontWeight: '800', letterSpacing: 0.2, color: '#FFFFFF' },
    time: { fontSize: 10.5, fontWeight: '700', color: 'rgba(255,255,255,0.55)', fontVariant: ['tabular-nums'] },
    del: {
        width: 20,
        height: 20,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#0B0C0F',
        boxShadow: 'inset 0 2px 3px rgba(0,0,0,0.8)',
    },
});
