"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { NewSessionTarget } from "@/lib/new-session-context";
import { openHomeProject, openHomeTarget } from "./new-session";

export type HomeFolderPicker = (opener: HTMLElement, onPicked: (target: NewSessionTarget) => void) => void;

interface Props {
  freshCwd: string | null;
  onNewSession: (target: NewSessionTarget) => void;
  onPickFolder: HomeFolderPicker;
  onSearch: () => void;
  onReturn: () => void;
}

export function useHomeProjectOpening({ freshCwd, onNewSession, onPickFolder, onSearch, onReturn }: Props) {
  const picker = useRef<symbol | null>(null);
  const pending = useRef<AbortController | null>(null);
  const workspace = useRef({ freshCwd, start: onNewSession, resume: onReturn });
  workspace.current = { freshCwd, start: onNewSession, resume: onReturn };
  const [opening, setOpening] = useState(false);
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => () => {
    picker.current = null;
    pending.current?.abort();
    pending.current = null;
  }, []);

  function cancel() {
    picker.current = null;
    pending.current?.abort();
    pending.current = null;
    setOpening(false);
    setFailed(false);
  }

  function pickFolder(opener: HTMLElement) {
    const request = Symbol();
    picker.current = request;
    onPickFolder(opener, (target) => {
      if (picker.current !== request) return;
      picker.current = null;
      const current = workspace.current;
      openHomeTarget(target, current.freshCwd, current);
    });
  }

  function openFolder(opener: HTMLElement) {
    cancel();
    pickFolder(opener);
  }

  function search() {
    cancel();
    onSearch();
  }

  async function openProject(root: string, opener: HTMLElement) {
    if (pending.current) return;
    picker.current = null;
    const controller = new AbortController();
    pending.current = controller;
    setOpening(true);
    setFailed(false);
    try {
      await openHomeProject(root, freshCwd, {
        resume: onReturn,
        start: onNewSession,
        chooseFolder: () => pickFolder(opener),
      }, controller.signal);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setOpening(false);
      }
    }
  }

  return { opening, failed, openProject, openFolder, search, cancel };
}
