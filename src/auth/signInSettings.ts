// Admin App settings → Customer app sign-in switches (signin.password / google / apple / vipps), the same ones
// gopanda-mobile reads (joserver GET /api/app-settings/mobile). The API enforces them too (method_disabled).
import { useEffect, useState } from 'react';
import axios from 'axios';
import { customerApiRoot } from './customerApi';

/** The loaded settings, or undefined while loading or when the request failed (the screen keeps its default buttons). */
export function useSignInSettings(): Record<string, boolean> | undefined {
  const [settings, setSettings] = useState<Record<string, boolean> | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data } = await axios.get(`${customerApiRoot()}/app-settings/mobile`, { timeout: 10_000, withCredentials: false });
        if (active && data && typeof data.settings === 'object' && data.settings) setSettings(data.settings);
      } catch {
        // Offline, older API or no API configured: default buttons.
      }
    })();
    return () => { active = false; };
  }, []);
  return settings;
}
