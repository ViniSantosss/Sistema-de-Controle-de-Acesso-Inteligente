#include "sensors/nfcHistory.h"
#include "time/systemClock.h"
#include <LittleFS.h>
#include <ArduinoJson.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <time.h>
namespace {
constexpr size_t LIMITE = 256;
constexpr int64_t JANELA = 86400;
struct Evento { int64_t timestamp; uint8_t tipo; char nome[64]; };
Evento eventos[LIMITE];
size_t total = 0;
QueueHandle_t fila = nullptr;
bool disponivel = false, pendente = false;
int64_t incompletoAte = 0;
uint32_t ultimaGravacao = 0;
volatile bool perda = false;
void adicionar(Evento e) {
    if (total == LIMITE) {
        incompletoAte = max(incompletoAte, eventos[0].timestamp + JANELA);
        memmove(eventos, eventos + 1, (LIMITE - 1) * sizeof(Evento));
        --total;
    }
    eventos[total++] = e;
}
bool salvar() {
    File f = LittleFS.open("/historico_nfc_v2.tmp", "w");
    if (!f) return false;
    bool ok = f.write(reinterpret_cast<const uint8_t*>(&incompletoAte), sizeof(incompletoAte)) == sizeof(incompletoAte);
    ok = ok && f.write(reinterpret_cast<const uint8_t*>(eventos), total * sizeof(Evento)) == total * sizeof(Evento);
    f.close();
    return ok && LittleFS.rename("/historico_nfc_v2.tmp", "/historico_nfc_v2.bin");
}
}
void inicializarHistoricoNFC() {
    fila = xQueueCreate(32, sizeof(Evento));
    if (!fila) return;
    if (LittleFS.exists("/historico_nfc_v2.bin")) {
        File f = LittleFS.open("/historico_nfc_v2.bin", "r");
        if (!f || f.read(reinterpret_cast<uint8_t*>(&incompletoAte), sizeof(incompletoAte)) != sizeof(incompletoAte)) return;
        Evento e;
        while (f.read(reinterpret_cast<uint8_t*>(&e), sizeof(e)) == sizeof(e)) {
            if (e.timestamp > 0 && e.tipo <= 5) adicionar(e);
        }
        f.close();
    } else if (LittleFS.exists("/historico_nfc.bin")) {
        struct EventoAntigo { int64_t timestamp; uint8_t tipo; };
        File f = LittleFS.open("/historico_nfc.bin", "r");
        if (f && f.read(reinterpret_cast<uint8_t*>(&incompletoAte), sizeof(incompletoAte)) == sizeof(incompletoAte)) {
            EventoAntigo antigo;
            while (f.read(reinterpret_cast<uint8_t*>(&antigo), sizeof(antigo)) == sizeof(antigo)) {
                if (antigo.timestamp > 0 && antigo.tipo <= 5) { Evento novo = {antigo.timestamp, antigo.tipo, {0}}; adicionar(novo); }
            }
            pendente = true;
        }
        f.close();
    }
    disponivel = true;
}
void registrarEventoNFC(ResultadoLeituraNFC resultado, const String& nomeUsuario) {
    uint8_t tipo;
    switch (resultado) {
        case ResultadoLeituraNFC::CHAVE_VINCULADA: tipo = 0; break;
        case ResultadoLeituraNFC::AUTORIZADO: tipo = 1; break;
        case ResultadoLeituraNFC::CHAVE_DESCONHECIDA: tipo = 2; break;
        case ResultadoLeituraNFC::CHAVE_EXPIRADA: tipo = 3; break;
        case ResultadoLeituraNFC::USUARIO_DESATIVADO: tipo = 4; break;
        case ResultadoLeituraNFC::VALIDADE_INDISPONIVEL: tipo = 5; break;
        default: return;
    }
    if (!disponivel || !horarioSistemaConfiavel()) { perda = true; return; }
    Evento e = {static_cast<int64_t>(time(nullptr)), tipo};
    snprintf(e.nome, sizeof(e.nome), "%s", nomeUsuario.c_str());
    if (xQueueSend(fila, &e, 0) != pdTRUE) perda = true;
}
void processarHistoricoNFCPendente() {
    if (!disponivel) return;
    Evento e;
    while (xQueueReceive(fila, &e, 0) == pdTRUE) { adicionar(e); pendente = true; }
    if (horarioSistemaConfiavel()) {
        int64_t agora = time(nullptr);
        if (perda) { perda = false; incompletoAte = agora + JANELA; pendente = true; }
        size_t n = 0;
        while (n < total && eventos[n].timestamp < agora - JANELA) ++n;
        if (n) { memmove(eventos, eventos+n, (total-n)*sizeof(Evento)); total -= n; pendente = true; }
    }
    if (pendente && millis() - ultimaGravacao >= 1000) {
        ultimaGravacao = millis();
        if (salvar()) pendente = false;
        else Serial.println("Historico NFC: falha ao persistir eventos.");
    }
}
String obterHistoricoNFCJson() {
    JsonDocument doc;
    const bool confiavel = horarioSistemaConfiavel();
    int64_t agora = confiavel ? time(nullptr) : 0;
    doc["disponivel"] = disponivel;
    doc["horarioConfiavel"] = confiavel;
    doc["agora"] = agora;
    doc["completo"] = !perda && incompletoAte <= agora;
    doc["persistido"] = !pendente;
    JsonArray lista = doc["eventos"].to<JsonArray>();
    if (disponivel && confiavel) {
        for (size_t i=0;i<total;i++) {
            if (eventos[i].timestamp < agora-JANELA || eventos[i].timestamp > agora) continue;
            JsonArray item = lista.add<JsonArray>();
            item.add(eventos[i].timestamp); item.add(eventos[i].tipo); item.add(eventos[i].nome);
        }
    }
    String resposta; serializeJson(doc,resposta); return resposta;
}
