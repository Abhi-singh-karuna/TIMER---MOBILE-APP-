import React, { useRef, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Animated, ScrollView, useWindowDimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { JournalEntry, JOURNAL_CURRENCY } from '../../../constants/data';

interface JournalMarkPopupProps {
    visible: boolean;
    /** Screen position of the tapped mark. */
    position: { x: number; y: number };
    /** The notes / expenses of the tapped mark (a merged mark has several). */
    items: JournalEntry[];
    onEdit: (id: number) => void;
    onDelete: (id: number) => void;
    onClose: () => void;
}

const NOTE_COLOR = '#9CC2FF';
const MONEY_COLOR = '#FFD54F';
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const formatMark = (n: number) => `${JOURNAL_CURRENCY}${Math.round(n).toLocaleString('en-US')}`;

/** Same card as the subtask status and habit popups: read a note or an expense, then edit or delete it. */
export default function JournalMarkPopup({ visible, position, items, onEdit, onDelete, onClose }: JournalMarkPopupProps) {
    const { width: screenWidth, height: screenHeight } = useWindowDimensions();
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const scaleAnim = useRef(new Animated.Value(0.8)).current;
    const [confirmId, setConfirmId] = useState<number | null>(null);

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

    const pad = 12;
    const width = Math.min(280, screenWidth - 2 * pad);
    const maxH = Math.min(380, screenHeight - 2 * pad);
    // opens to the right of the mark (the rail is on the left edge), centred on it
    const estH = Math.min(maxH, items.reduce((h, it) => h + 96 + Math.min(4, Math.ceil(it.text.length / 34)) * 18, 12));
    let left = position.x + 24;
    let top = position.y - estH / 2;
    if (left + width > screenWidth - pad) left = screenWidth - width - pad;
    if (top + estH > screenHeight - pad) top = screenHeight - estH - pad;
    if (top < pad) top = pad;

    return (
        <Modal visible transparent animationType="none" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']} statusBarTranslucent>
            <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
                <Animated.View style={[styles.popup, { left, top, width, maxHeight: maxH, opacity: fadeAnim, transform: [{ scale: scaleAnim }] }]}>
                    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                        {items.map(it => {
                            const note = it.type === 'note';
                            const color = note ? NOTE_COLOR : MONEY_COLOR;
                            return (
                                <View key={it.id} style={styles.item}>
                                    <View style={styles.head}>
                                        <MaterialIcons name={note ? 'sticky-note-2' : 'payments'} size={14} color={color} />
                                        <Text style={[styles.kind, { color }]}>{note ? 'NOTE' : 'EXPENSE'}</Text>
                                        <Text style={styles.time}>{hhmm(it.timeMinutes)}</Text>
                                    </View>
                                    {!note && <Text style={styles.amount}>{formatMark(it.amount ?? 0)}</Text>}
                                    <Text style={styles.text}>{it.text}</Text>
                                    {confirmId === it.id ? (
                                        <View style={styles.actions}>
                                            <Text style={styles.confirmText}>Delete?</Text>
                                            <TouchableOpacity activeOpacity={0.7} style={styles.round} onPress={() => { Haptics.selectionAsync(); setConfirmId(null); }}>
                                                <MaterialIcons name="close" size={14} color="rgba(255,255,255,0.7)" />
                                            </TouchableOpacity>
                                            <TouchableOpacity
                                                activeOpacity={0.7}
                                                style={[styles.round, styles.roundYes]}
                                                onPress={() => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); setConfirmId(null); onDelete(it.id); }}
                                            >
                                                <MaterialIcons name="check" size={14} color="#0A0C10" />
                                            </TouchableOpacity>
                                        </View>
                                    ) : (
                                        <View style={styles.actions}>
                                            <TouchableOpacity activeOpacity={0.85} style={styles.editBtn} onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onEdit(it.id); }}>
                                                <Text style={styles.editText}>EDIT</Text>
                                            </TouchableOpacity>
                                            <TouchableOpacity activeOpacity={0.7} style={styles.round} onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setConfirmId(it.id); }}>
                                                <MaterialIcons name="delete-outline" size={15} color="#FF8A8A" />
                                            </TouchableOpacity>
                                        </View>
                                    )}
                                </View>
                            );
                        })}
                    </ScrollView>
                </Animated.View>
            </TouchableOpacity>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
    popup: {
        position: 'absolute',
        padding: 12,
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
    item: { gap: 8 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    kind: { fontSize: 10.5, fontWeight: '800', letterSpacing: 1.2 },
    time: { marginLeft: 'auto', fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.55)', fontVariant: ['tabular-nums'] },
    amount: { fontSize: 22, fontWeight: '800', color: MONEY_COLOR, fontVariant: ['tabular-nums'] },
    text: {
        fontSize: 13,
        lineHeight: 19,
        fontWeight: '500',
        color: 'rgba(255,255,255,0.88)',
        padding: 10,
        borderRadius: 12,
        backgroundColor: 'rgba(0,0,0,0.4)',
        boxShadow: 'inset 0 2px 5px rgba(0,0,0,0.85)',
    },
    actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    editBtn: { flex: 1, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
    editText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 1.1, color: '#000000' },
    round: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0B0C0F', boxShadow: 'inset 0 2px 3px rgba(0,0,0,0.8)' },
    roundYes: { backgroundColor: '#FF8A8A' },
    confirmText: { flex: 1, fontSize: 12, fontWeight: '800', color: '#FF8A8A' },
});
