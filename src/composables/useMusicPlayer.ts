import { computed, inject, provide, ref } from "vue";
import type { InjectionKey } from "vue";
import type { MusicButton } from "../types";

export function useMusicPlayer(musicButtons: { value: MusicButton[] }) {
    const playingMusicId = ref<string | null>(null);
    const isPaused = ref(false);
    const volume = ref(80);
    const isMuted = ref(false);
    const isLooping = ref(false);
    const musicEmbedSrc = ref("");

    // ytCmd is called on the component ref — stored here so callers can invoke it
    let _ytCmd: ((func: string, args?: unknown[]) => void) | null = null;

    function setYtCmd(fn: (func: string, args?: unknown[]) => void) {
        _ytCmd = fn;
    }

    function ytCmd(func: string, args: unknown[] = []) {
        _ytCmd?.(func, args);
    }

    function extractVideoId(url: string): string | null {
        const m = url.match(/[?&]v=([\w-]+)/) || url.match(/youtu\.be\/([\w-]+)/);
        return m ? m[1] : null;
    }

    function buildEmbedUrl(videoId: string): string {
        const loopParams = isLooping.value ? `&loop=1&playlist=${videoId}` : "";
        return (
            `https://www.youtube-nocookie.com/embed/${videoId}` +
            `?enablejsapi=1&autoplay=1&mute=1&controls=1&rel=0${loopParams}`
        );
    }

    function play(btn: MusicButton) {
        const videoId = extractVideoId(btn.youtubeUrl);
        if (!videoId) return;
        if (playingMusicId.value === btn.id && isPaused.value) {
            isPaused.value = false;
            ytCmd("playVideo");
            return;
        }
        playingMusicId.value = btn.id;
        isPaused.value = false;
        musicEmbedSrc.value = buildEmbedUrl(videoId);
    }

    function stop() {
        playingMusicId.value = null;
        isPaused.value = false;
        musicEmbedSrc.value = "";
    }

    function togglePause() {
        if (!playingMusicId.value) return;
        isPaused.value = !isPaused.value;
        ytCmd(isPaused.value ? "pauseVideo" : "playVideo");
    }

    function setVolume(val: number) {
        volume.value = val;
        if (isMuted.value && val > 0) {
            isMuted.value = false;
            ytCmd("unMute");
        }
        ytCmd("setVolume", [val]);
    }

    function toggleMute() {
        isMuted.value = !isMuted.value;
        ytCmd(isMuted.value ? "mute" : "unMute");
        if (!isMuted.value) ytCmd("setVolume", [volume.value]);
    }

    function toggleLoop() {
        isLooping.value = !isLooping.value;
        if (playingMusicId.value) {
            const btn = musicButtons.value.find((b) => b.id === playingMusicId.value);
            if (btn) {
                const videoId = extractVideoId(btn.youtubeUrl);
                if (videoId) {
                    isPaused.value = false;
                    musicEmbedSrc.value = buildEmbedUrl(videoId);
                }
            }
        }
    }

    const currentTrackLabel = computed(() => {
        if (!playingMusicId.value) return null;
        return musicButtons.value.find((b) => b.id === playingMusicId.value)?.label ?? null;
    });

    return {
        playingMusicId,
        isPaused,
        volume,
        isMuted,
        isLooping,
        musicEmbedSrc,
        currentTrackLabel,
        setYtCmd,
        play,
        stop,
        togglePause,
        setVolume,
        toggleMute,
        toggleLoop,
    };
}

export type MusicPlayerContext = ReturnType<typeof useMusicPlayer>;

export const musicPlayerKey = Symbol("musicPlayer") as InjectionKey<MusicPlayerContext>;

export function provideMusicPlayer(ctx: MusicPlayerContext) {
    provide(musicPlayerKey, ctx);
}

export function injectMusicPlayer(): MusicPlayerContext {
    const ctx = inject(musicPlayerKey);
    if (!ctx) throw new Error("useMusicPlayer not provided");
    return ctx;
}
