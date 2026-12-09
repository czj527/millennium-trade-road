import type { ScenarioPack } from '../types/scenario';
import { seedMinimalPack } from './scenarios/_seed-minimal';

const registry = new Map<string, ScenarioPack>();

export function registerScenario(pack: ScenarioPack): ScenarioPack {
  if (registry.has(pack.id)) {
    throw new Error(`registry: 剧本 ID 重复注册 (${pack.id})`);
  }
  registry.set(pack.id, pack);
  return pack;
}

export function registerScenarioIfAbsent(pack: ScenarioPack): ScenarioPack {
  const existing = registry.get(pack.id);
  return existing ?? registerScenario(pack);
}

export function getScenario(scenarioId: string): ScenarioPack | undefined {
  return registry.get(scenarioId);
}

export function requireScenario(scenarioId: string): ScenarioPack {
  const pack = registry.get(scenarioId);
  if (!pack) throw new Error(`registry: 未找到剧本 (${scenarioId})`);
  return pack;
}

export function listScenarioIds(): string[] {
  return [...registry.keys()];
}

export function listScenarios(): ScenarioPack[] {
  return [...registry.values()];
}

registerScenarioIfAbsent(seedMinimalPack);
