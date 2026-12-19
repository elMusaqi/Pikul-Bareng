class HapticEngine {
  private enabled = true;

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled && this.isSupported()) {
      navigator.vibrate(0);
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private vibrate(pattern: number | number[]) {
    if (!this.enabled || !this.isSupported()) return;
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore browser vibration policy restrictions
    }
  }

  public triggerJump(syncBonus = false) {
    this.vibrate(syncBonus ? [18, 28, 24] : 18);
  }

  public triggerBrace() {
    this.vibrate([26, 22, 16]);
  }

  public triggerImpact(severity: number, isHazard = false) {
    if (isHazard) {
      // Crisp staccato warning pulse for frost/hazard pickups vs blunt cargo thud
      this.vibrate(severity >= 0.55 ? [40, 26, 75, 28, 55] : [32, 24, 52]);
      return;
    }
    if (severity >= 0.7) {
      this.vibrate([90, 32, 115, 30, 50]);
    } else if (severity >= 0.35) {
      this.vibrate([52, 26, 64]);
    } else {
      this.vibrate([30, 18, 22]);
    }
  }

  public triggerWeatherShift(intensity = 0.6) {
    if (intensity >= 0.8) {
      this.vibrate([22, 30, 36, 32, 48]);
    } else if (intensity >= 0.4) {
      this.vibrate([16, 26, 28]);
    } else {
      this.vibrate([12, 20, 18]);
    }
  }

  public triggerProximityInteraction(kind: 'high_five' | 'pat_back' | 'panic_flail' | 'emote' = 'emote') {
    if (kind === 'high_five') {
      this.vibrate([20, 22, 32]);
    } else if (kind === 'pat_back') {
      this.vibrate([14, 34, 14, 34, 18]);
    } else if (kind === 'panic_flail') {
      this.vibrate([14, 16, 14, 16, 16, 16, 20]);
    } else {
      this.vibrate([16, 22, 24]);
    }
  }

  public triggerOutcome(victory: boolean) {
    this.vibrate(victory ? [24, 40, 24, 40, 50] : [120, 45, 90]);
  }
}

export const hapticEngine = new HapticEngine();
