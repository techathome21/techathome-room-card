# LAB Validation / Validação LAB — V0.1.5

Date / Data: 2026-12-15
Source commit: `1bcd8478831177e174026f4cabaff716b8200d11`
Source blob: `9fc7606f410503d720d7deb7405e944b9f3fc19b`

## Evidence / Evidência

Integrator acceptance: “tudo ok nos testes que realizei. tudo funcional”.
Earlier LAB evidence: living room and office views; office sensor displayed after native area assignment; minimal configuration confirmed working. Version 0.1.2 accepted; 0.1.3 explicitly not adopted; 0.1.4 is the basis of 0.1.5.

Aceitação funcional geral pelo integrador; não equivale à execução individual de todos os casos abaixo. / General functional acceptance by integrator; not evidence of individual execution of every case below.

| ID | Check / Verificação | Evidence / Evidência |
|---|---|---|
| S01 | JavaScript syntax / Sintaxe | PASS, development session |
| S02 | Area ordering / Ordenação | PASS, synthetic |
| S03 | Temperature filter / Filtro temperatura | PASS, synthetic |
| S04 | Humidity filter / Filtro humidade | PASS, synthetic |
| S05 | Missing area retained / Área ausente preservada | PASS, synthetic |
| S06 | Previous sensor retained in options / Sensor anterior preservado nas opções | PASS, synthetic |
| S07 | Override retained on area change / Override preservado | PASS, synthetic |
| S08 | Grid options retained / Opções grid preservadas | PASS, synthetic |
| S09 | Original config unchanged / Configuração original intacta | PASS, synthetic |
| S10 | Identical change ignored / Alteração idêntica ignorada | PASS, synthetic |
| S11 | Clearing sensor removes override / Limpar sensor | PASS, synthetic |
| S12 | Title update / Alteração título | PASS, synthetic |
| S13 | One decimal temperature / Uma decimal | PASS, synthetic |
| L01 | General real LAB acceptance / Aceitação real geral | Accepted by integrator |
| L02 | Individual editor event counts and focus / Eventos e foco | Not individually evidenced |
| L03 | Registry change and failure recovery / Alterações e falhas dos registos | Not individually evidenced |
| L04 | Non-admin permissions / Permissões não admin | Pending |
| L05 | Device/browser matrix / Matriz dispositivos | Pending |
| L06 | Classic card coexistence / Coexistência | Not individually evidenced |

12 synthetic assertions plus syntax validation were reported during development. Published source was read back and matched the generated source. No independent browser automation run or full end-to-end regression evidence is claimed.

For further LAB checks: add a card through the picker, select area, save and reopen, change area, select and clear optional sensors, verify existing YAML keys, change registry membership, test unavailable states, verify actual commands and compare desktop/mobile layouts. Test a non-admin account before customer rollout.

Para rollback, restaurar a versão anterior validada e atualizar o parâmetro de cache do recurso. / For rollback, restore the previous validated file and update the resource cache parameter.

**Status: LAB accepted, not stable / LAB aceite, não estável.**
