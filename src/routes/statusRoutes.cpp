#include "routes/statusRoutes.h"
#include "routes/authRoutes.h"
#include "tasks/core0Tasks.h"
#include "hardware/doorLock.h"
#include "system/systemLogger.h"

#include <ArduinoJson.h>
#include <WiFi.h>

void configurarRotasStatus(WebServer& server) {
    server.on("/api/porta", HTTP_GET, [&server]() {
        if (!exigirSessaoAdministrativa(server)) return;
        JsonDocument doc;
        doc["disponivel"] = estadoPortaDisponivel();
        doc["aberta"] = portaEstaAberta();
        String json;
        serializeJson(doc, json);
        server.send(200, "application/json", json);
    });
    server.on("/api/porta/abrir", HTTP_POST, [&server]() {
        if (!exigirSessaoAdministrativa(server)) return;
        if (server.arg("plain") != "{\"confirmar\":true}") {
            server.send(400, "application/json", "{\"erro\":\"Confirmacao necessaria.\"}");
            return;
        }
        if (!estadoPortaDisponivel() || portaEstaAberta()) {
            server.send(409, "application/json", "{\"erro\":\"Porta aberta ou sensor indisponivel.\"}");
            return;
        }
        if (!solicitarLiberacaoTranca()) {
            server.send(409, "application/json", "{\"erro\":\"Tranca indisponivel ou ja acionada.\"}");
            return;
        }
        registrarLog(LogLevel::INFO, "Tranca liberada manualmente pelo administrador.");
        server.send(200, "application/json", "{\"mensagem\":\"Tranca liberada por 3 segundos.\"}");
    });
    server.on("/api/status", HTTP_GET, [&server]() {
        if (!exigirSessaoAdministrativa(server)) {
            return;
        }
        JsonDocument documento;
        documento["status"] = "online";
        documento["wifi"] = WiFi.status() == WL_CONNECTED;
        documento["ssid"] = WiFi.status() == WL_CONNECTED ? WiFi.SSID() : "";
        documento["ip"] = WiFi.localIP().toString();

        String json;
        serializeJson(documento, json);

        server.send(200, "application/json", json);
    });
}
