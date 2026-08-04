import { useCallback, useEffect, useState } from 'react';

/**
 * Enumerate the user's cameras and microphones, and keep the list current.
 *
 * Two behaviours of `enumerateDevices` regularly surprise people:
 *
 * 1. **Labels are empty until permission is granted.** Before the user accepts
 *    the camera prompt, every device has `label: ""` and often a blank
 *    `deviceId`. This is an anti-fingerprinting measure, not a bug — a page
 *    that could read your exact hardware list without asking would be a
 *    tracking vector. It means a device picker shown *before* the permission
 *    prompt can only say "Microphone 1", "Microphone 2".
 *
 * 2. **The list changes while the page is open.** Plugging in a headset,
 *    opening a laptop lid, a Bluetooth device connecting — all fire
 *    `devicechange`. Enumerating once on mount gives you a picker that goes
 *    stale the moment someone plugs in the headset they intended to use.
 */

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
  kind: MediaDeviceKind;
}

export interface MediaDevices {
  cameras: MediaDeviceOption[];
  microphones: MediaDeviceOption[];
  speakers: MediaDeviceOption[];
  /** True once at least one device reports a real label. */
  hasLabels: boolean;
  refresh: () => Promise<void>;
}

function toOption(device: MediaDeviceInfo, index: number): MediaDeviceOption {
  const fallback =
    device.kind === 'videoinput'
      ? `Camera ${String(index + 1)}`
      : device.kind === 'audioinput'
        ? `Microphone ${String(index + 1)}`
        : `Speaker ${String(index + 1)}`;

  return {
    deviceId: device.deviceId,
    label: device.label || fallback,
    kind: device.kind,
  };
}

export function useMediaDevices(): MediaDevices {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

  const refresh = useCallback(async () => {
    // Not available over plain HTTP (except on localhost) or in an iframe
    // without the right permissions policy. Degrade rather than throw.
    if (!navigator.mediaDevices?.enumerateDevices) {
      setDevices([]);
      return;
    }

    try {
      setDevices(await navigator.mediaDevices.enumerateDevices());
    } catch {
      // Firefox can reject this in a private window. An empty list makes the
      // picker fall back to system defaults, which still works.
      setDevices([]);
    }
  }, []);

  useEffect(() => {
    /* `react-hooks/set-state-in-effect` flags the initial read, and it is
       right to be suspicious — but this is the pattern the rule explicitly
       permits: reading initial state from an external system that React knows
       nothing about, then subscribing to its change event below. There is no
       render-time way to learn what devices exist. */
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();

    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices) return;

    const handleChange = (): void => {
      void refresh();
    };

    mediaDevices.addEventListener('devicechange', handleChange);
    return () => {
      mediaDevices.removeEventListener('devicechange', handleChange);
    };
  }, [refresh]);

  const byKind = (kind: MediaDeviceKind): MediaDeviceOption[] =>
    devices.filter((device) => device.kind === kind).map(toOption);

  return {
    cameras: byKind('videoinput'),
    microphones: byKind('audioinput'),
    speakers: byKind('audiooutput'),
    hasLabels: devices.some((device) => device.label !== ''),
    refresh,
  };
}
