# Lighting View & Covers View — LAB baseline / Referência LAB

**2026-12-15:** Both V0.1.1 visual editors and V0.1.0 functional views accepted by the integrator. Not stable releases.

## Português (Portugal)

Copiar os dois ficheiros JavaScript para /config/www/ e registar recursos Lovelace do tipo module:
- /local/techathome-lighting-view.js?v=0.1.1
- /local/techathome-covers-view.js?v=0.1.1

Criar manualmente as subvistas e paths. Adicionar os cartões no editor visual ou em YAML.

```yaml
type: custom:techathome-lighting-view
scope: interior
grid_options:
  columns: full
```

Para exterior usar scope: exterior. Título opcional: title. A vista interior apresenta só entidades ligadas, agrupadas por piso e divisão; a exterior apresenta lista plana. Desligar individualmente ou em grupo (global, piso, divisão no interior). Etiquetas Iluminação e Exterior nas entidades; domínio light/switch; entidades desativadas excluídas. Sem área/piso: agrupamentos separados. Indisponíveis contabilizadas separadamente. A lógica de descoberta segue Lighting V1.1.3, incluindo entidades ocultas mas não desativadas.

```yaml
type: custom:techathome-covers-view
grid_options:
  columns: full
```

Todos os cover com etiqueta Cover, não desativados, são apresentados, incluindo fechados e indisponíveis. Agrupamento por piso e divisão. Comandos Abrir/Parar/Fechar individuais, divisão, piso e global filtrados por supported_features e disponibilidade. Posição válida 0–100; sem posição válida, sem barra. Contador de abertos exclui movimento, contabilizado separadamente. Editor permite título opcional. Descoberta segue Covers V1.0.1.

Os cartões consultam registos nativos via WebSocket; reavaliam alvos no momento do comando; não necessitam de grupos auxiliares. Sem confirmação global nesta baseline. Comandos bloqueados enquanto pedido ou atualização de registos em curso, inclusive Parar durante pedido pendente; testar latência e possibilidade de parar antes de produção. Entidades de grupo HA etiquetadas podem comandar membros além do âmbito; etiquetar apenas entidades finais para evitar sobreposição.

## English

Install both JavaScript modules using the paths above; create manual subviews and navigation paths. Lighting View scope is interior or exterior; optional title. Interior lists only lights currently on, grouped by floor and area; exterior is flat. Turn off individual lights or groups, including floor/area in interior. Uses Iluminação and Exterior entity labels, light/switch domains, excludes disabled entities, includes hidden enabled entities to match Lighting V1.1.3. Unassigned entities are grouped separately; unavailable counts are separate.

Covers View lists every enabled cover entity tagged Cover, including closed and unavailable covers. Floor/area grouping, global/floor/area/individual open/stop/close, capability and availability filtering, valid position bar only, separate moving/unavailable counts. Optional title. Matches Covers V1.0.1 discovery.

Both views query native registries, re-evaluate targets at command time, and need no helper groups. Global confirmation is not implemented. Commands including Stop are locked during a pending service call or registry refresh; test latency and stop reachability before production. Tag leaf entities only: labeled HA group entities may act on members outside the selected scope.

## Validation / Validação

| Component | Source blob | Synthetic assertions | LAB |
|---|---|---|---|
| Lighting View 0.1.0 | e5420f17c46a9908f16e6d2f1da39a44caead6a5 | 14/14 | accepted |
| Lighting View 0.1.1 | 392bb0c3f2dbc0bfcd086c67b865952c6988a726 | 9/9 editor | accepted |
| Covers View 0.1.0 | 1a3a6036e33db9e7ca7623accaf43526996a0175 | 22/22 | accepted |
| Covers View 0.1.1 | c9af60c964c338f324e7c61c7330d5041e37c219 | 7/7 editor | accepted |

Development-session results; no independent browser automation run. Integrator reported all proposed tests positive. Non-admin functional validation: PASS, reported by integrator on 2026-12-15. Pending: group entity policy, pending-command stop reachability, reconnect/fault recovery, target permission errors, HACS distribution and device matrix. Rollback: restore prior validated JS and resource cache suffix.

## Changelog / Histórico

- 0.1.0: descoberta e controlo hierárquico / discovery and hierarchical controls.
- 0.1.1: editor visual, âmbito Lighting e títulos opcionais / visual editor, Lighting scope and optional titles. Runtime preserved.
