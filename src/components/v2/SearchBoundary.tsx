"use client";
import { Component, type ReactNode } from "react";

/** Keeps a rendering error inside the search overlay from taking down the whole page. */
export default class SearchBoundary extends Component<{ children: ReactNode; onClose: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error("[search overlay]", error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="fixed inset-0 z-50 flex items-start justify-center bg-[rgba(10,20,16,.42)] px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Search">
        <div className="w-full max-w-[520px] rounded-[24px] bg-white p-6 text-center shadow-xl">
          <p className="text-[16px] font-semibold">Search could not be shown.</p>
          <p className="mt-2 text-[14px] muted2">Something went wrong displaying these results. You can close this and keep browsing.</p>
          <button type="button" onClick={this.props.onClose} className="btn2 btn2-primary mt-4" aria-label="Close search">Close search</button>
        </div>
      </div>
    );
  }
}
