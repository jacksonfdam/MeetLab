import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { useMeetingStore } from '@/stores/meeting-store';

/**
 * Floating emoji reactions.
 *
 * `pointer-events-none` on the container is essential: this layer covers the
 * entire meeting, and without it every reaction would swallow clicks meant for
 * the controls underneath.
 *
 * Each reaction removes itself from the store after its animation. Leaving
 * them would grow the array forever — a leak that also slowly increases the
 * work `AnimatePresence` does on every render.
 */
const REACTION_LIFETIME_MS = 2_600;

export function ReactionOverlay() {
  const reactions = useMeetingStore((state) => state.reactions);
  const expireReaction = useMeetingStore((state) => state.expireReaction);

  useEffect(() => {
    if (reactions.length === 0) return;

    const timers = reactions.map((reaction) =>
      window.setTimeout(() => {
        expireReaction(reaction.id);
      }, REACTION_LIFETIME_MS),
    );

    return () => {
      timers.forEach((timer) => {
        window.clearTimeout(timer);
      });
    };
  }, [reactions, expireReaction]);

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-24 z-20 flex justify-center"
      aria-live="polite"
    >
      <AnimatePresence>
        {reactions.map((reaction, index) => (
          <motion.div
            key={reaction.id}
            initial={{ opacity: 0, y: 20, scale: 0.5 }}
            animate={{ opacity: 1, y: -140, scale: 1 }}
            exit={{ opacity: 0, scale: 0.5 }}
            transition={{ duration: REACTION_LIFETIME_MS / 1000, ease: 'easeOut' }}
            // Spread them out so simultaneous reactions do not overlap exactly.
            style={{ position: 'absolute', left: `${String(45 + ((index * 7) % 20))}%` }}
            className="flex flex-col items-center gap-1"
          >
            <span className="text-4xl drop-shadow-lg">{reaction.emoji}</span>
            <span className="rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white">
              {reaction.fromName}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
