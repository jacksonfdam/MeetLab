---
id: frontend-08
track: frontend
order: 8
title: Enumerating cameras and microphones
duration: 15
difficulty: intermediate
summary: Why device labels are empty before permission, and why enumerating once is a bug.
objectives:
  - List the user's input devices and keep the list current
  - Understand the anti-fingerprinting rules that hide device labels
  - Handle devices appearing and disappearing while the page is open
---

## Two surprises in one API

`navigator.mediaDevices.enumerateDevices()` returns a list of cameras, microphones and speakers. Two of its behaviours regularly catch people out.

### 1. Labels are empty until permission is granted

Before the user accepts the camera prompt, every device has `label: ""` and often a blank `deviceId`.

This is deliberate. A page that could read your exact hardware list without asking would be a superb fingerprinting vector — "Logitech BRIO, Scarlett 2i2, AirPods Pro" identifies a person quite well.

The practical consequence: a device picker shown _before_ the permission prompt can only offer "Microphone 1", "Microphone 2". That is why the lobby requests media first, then re-enumerates:

```tsx
useEffect(() => {
  if (media.status === 'ready') void refreshDevices();
}, [media.status, refreshDevices]);
```

### 2. The list changes while the page is open

Plugging in a headset, opening a laptop lid, a Bluetooth device connecting — all fire `devicechange`. Enumerating once on mount gives you a picker that goes stale exactly when someone plugs in the headset they intended to use.

```ts
mediaDevices.addEventListener('devicechange', handleChange);
return () => mediaDevices.removeEventListener('devicechange', handleChange);
```

## Degrade, do not throw

`navigator.mediaDevices` is `undefined` outside a secure context, and Firefox can reject `enumerateDevices` in a private window. Neither should break the page:

```ts
if (!navigator.mediaDevices?.enumerateDevices) {
  setDevices([]);
  return;
}
```

An empty list makes the picker fall back to system defaults, which still works.

## A note on the lint rule

`react-hooks/set-state-in-effect` flags the initial read. It is right to be suspicious, but this is the case the rule explicitly permits: reading initial state from an external system React knows nothing about, then subscribing to its change event. There is no render-time way to learn what devices exist. Disable it _with a comment explaining why_ — a bare disable is how rules become noise.

## Common mistakes

- Building the picker before requesting permission and shipping "Microphone 1"
- Enumerating once and never again
- Using `deviceId` as a React `key` — it is `""` before permission, so every device collides

## Challenge

Detect when the device a user selected is unplugged mid-meeting, and fall back to the system default automatically with a toast explaining what happened. Test by disconnecting a Bluetooth headset during a call — the failure is silent otherwise, and the user simply becomes inaudible.

## AI prompt

> Explain the browser's privacy model for `enumerateDevices()`: when `label` and `deviceId` are populated, how `deviceId` is scoped per-origin and how long it persists, and what changes after `getUserMedia` succeeds.
>
> Then: I want a device picker that remembers the user's choice across sessions. Given that `deviceId` values can be rotated when site data is cleared, and the device may be absent at next load, design a storage-and-fallback strategy. Show how to distinguish "the saved device is unplugged" from "the saved id is stale", and what `getUserMedia` constraints to use in each case.

## Summary

- Labels are hidden until permission is granted — that is anti-fingerprinting, not a bug
- Subscribe to `devicechange`; a one-shot enumeration goes stale
- Degrade to an empty list rather than throwing

**Next:** actually asking for the camera.
