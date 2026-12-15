# Tech@Home Adaptive Room View — V0.1.5

**Estado / Status:** LAB accepted by integrator — 15 December 2026. Not a stable release.
**Source baseline:** commit `1bcd8478831177e174026f4cabaff716b8200d11`, blob `9fc7606f410503d720d7deb7405e944b9f3fc19b`.

## Português (Portugal)

### Objetivo

Vista universal de uma divisão, com design Quiet Luxury e descoberta automática baseada nos registos nativos do Home Assistant. É independente do Room Card clássico V2.2.3; ambos podem coexistir. A criação de vistas, subvistas e navigation paths continua manual.

### Instalação LAB

Descarregar [o JavaScript validado](https://github.com/techathome21/techathome-room-card/blob/1bcd8478831177e174026f4cabaff716b8200d11/techathome-room-view.js) e copiar para `/config/www/techathome-room-view.js`. Adicionar o recurso Lovelace do tipo module:

```yaml
url: /local/techathome-room-view.js?v=0.1.5
type: module
```

Atualizar o frontend e confirmar na consola `TECH@HOME ROOM VIEW V0.1.5`. Adicionar o cartão **Tech@Home Adaptive Room View** e selecionar uma área. Não remover o recurso do Room Card clássico se estiver em utilização. O HACS atual deste repositório distribui o cartão clássico, não esta versão LAB.

### Configuração mínima

```yaml
type: custom:techathome-room-view
area_id: escritorio
grid_options:
  columns: full
```

| Campo | Descrição |
|---|---|
| area_id | ID nativo persistente da área; obrigatório para apresentar uma divisão |
| title | Título opcional; por omissão, nome da área |
| temperature_entity | Sensor de temperatura elegível da área; opcional |
| humidity_entity | Sensor de humidade elegível da área; opcional |
| grid_options | Configuração nativa Lovelace, opcional |

O editor visual apresenta áreas por ordem alfabética, título opcional e seletores de sensores da área. Ao mudar de área, valores manuais anteriores são preservados e identificados se não forem elegíveis; selecionar Automático para os remover. O ícone é herdado da área.

### Procedimento standard de instalação

| Entidades | Área | Etiqueta / requisito |
|---|---|---|
| light, switch | Sim | Iluminação |
| cover | Sim | Cover |
| climate | Sim | Etiqueta configurada em Tech@Home Climate |
| sensor de temperatura | Sim | device_class: temperature |
| sensor de humidade | Sim | device_class: humidity |

A área da entidade tem precedência sobre a do dispositivo. Entidades desativadas ou ocultas são excluídas. A seleção manual de sensores continua limitada aos sensores elegíveis da área. Para temperatura automática: um sensor elegível único; se não existirem sensores, uma única fonte Climate válida com current_temperature; múltiplas fontes ambíguas não são selecionadas. Humidade automática requer um sensor elegível único.

### Comportamento e arquitetura

O cartão consulta os registos de áreas, dispositivos, entidades e etiquetas via WebSocket, subscreve eventos de alteração e utiliza os estados HA. Lighting e Covers são descobertos diretamente pelas etiquetas nas entidades; Climate usa os atributos scope, system_id, members e conflicts da integração Tech@Home Climate, excluindo conflitos. As integrações permanecem passivas; o cartão envia comandos às entidades reais.

Iluminação: controlo individual e desligar todas as luzes disponíveis ligadas da área. Estores: abrir, parar e fechar conforme supported_features; posição apenas quando válida. Climatização: More Info e ajuste do setpoint único respeitando limites, passo e funcionalidades suportadas; sem ajuste direto em off ou heat_cool. Temperaturas apresentadas com exatamente uma casa decimal, sem alterar a precisão dos comandos. Secções vazias são omitidas. Fundo personalizável pela variável CSS `--techathome-room-background`.

### Limitações e roadmap

Permissões de leitura dos registos para utilizadores não administradores ainda não validadas individualmente. Multimédia, histórico térmico, ordenação de secções e distribuição HACS do Adaptive Room View são futuras evoluções. Geração automática de vistas e paths em standby por decisão do integrador. Não foi publicada release estável.

## English

### Purpose and installation

Adaptive room control view with Quiet Luxury styling and native Home Assistant registry discovery. It is independent of the production Room Card V2.2.3. Follow the LAB installation and YAML example above; add **Tech@Home Adaptive Room View** through the card picker and select an area. Existing classic resources may remain installed. Current HACS metadata targets the classic card only.

### Configuration and discovery

`area_id` is the persistent native area ID. Optional `title`, `temperature_entity`, and `humidity_entity` override the default display within the eligible area. Native Lovelace grid options remain supported. The visual editor sorts areas, filters environmental sensors and preserves existing settings; clearing an override restores automatic mode. Area name and icon are inherited.

Assign entities to their native areas. Apply Iluminação to light/switch entities, Cover to cover entities and configured Climate system labels to climate entities. Environmental sensors require the relevant device class. Entity area takes priority over device area; disabled and hidden entities are excluded. Explicit sensor selection remains limited to eligible area sensors. Automatic temperature selects one eligible sensor, or, if none exists, one valid climate current_temperature source; ambiguous sources are omitted. Automatic humidity selects one eligible humidity sensor.

The frontend reads area, device, entity and label registries over WebSocket and subscribes to registry changes. Lighting and Covers are discovered directly from entity labels; Climate uses integration system metadata and excludes conflicts. Commands target actual entities, not passive aggregation integrations.

Individual lights and all currently on available lights can be switched off. Cover controls follow supported features; position is shown only when valid. Climate More Info remains available; direct single-setpoint adjustment follows limits, step and supported features and is disabled in off and heat_cool. Temperature display uses exactly one decimal without changing command precision. Empty sections are omitted. Background can be customized with `--techathome-room-background`.

### Scope and limitations

Non-admin registry permissions have not been independently validated. Multimedia, history, section ordering and HACS packaging are future work. Automatic view/path generation is deferred; navigation remains manual. This is a LAB baseline, not a stable release. See [validation](ADAPTIVE_ROOM_VIEW_VALIDATION_0.1.5.md) and [version history](ADAPTIVE_ROOM_VIEW_CHANGELOG.md).
