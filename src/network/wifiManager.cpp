#include "network/wifiManager.h"
#include <Arduino.h>
#include <WiFi.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include "routes/authRoutes.h"
#include "secrets.h"

static String rede, senha;
static uint32_t desconectadoDesde;
static bool apAtivo = false;
static bool testeAtivo = false;
static bool testePendente = false;
static uint32_t inicioPendente = 0;
static String novaRede, novaSenha;
static uint32_t inicioTeste;
static bool ativacaoPendente = false;
static uint32_t inicioAtivacao;
static bool encerramentoPendente = false;
static uint32_t inicioEncerramento;
static String estado = "idle", mensagemWifi = "Nenhum teste realizado.";

static bool ativarAP() {
    if (apAtivo && (WiFi.getMode() & WIFI_AP)) return true;
    String chave = ESP32_PASSWORD;
    if (chave.length() < 8 || chave.length() > 63) {
        Serial.println("AP indisponivel: senha administrativa precisa ter 8 a 63 caracteres.");
        return false;
    }
    WiFi.setAutoReconnect(false);
    WiFi.disconnect(false, false);
    WiFi.mode(WIFI_AP);
    apAtivo = WiFi.softAP("Controle-Acesso-Config", chave.c_str());
    if (apAtivo) Serial.println("AP de configuracao: 192.168.4.1");
    if (!apAtivo) {
        WiFi.mode(WIFI_STA);
        WiFi.setAutoReconnect(true);
        WiFi.begin(rede.c_str(), senha.isEmpty() ? nullptr : senha.c_str());
    }
    return apAtivo;
}

static void retornarAoAP() {
    WiFi.setAutoReconnect(false);
    WiFi.disconnect(false, false);
    WiFi.mode(WIFI_AP);
    apAtivo = WiFi.softAP("Controle-Acesso-Config", ESP32_PASSWORD);
    Serial.println("AP mantido para nova configuracao.");
}

void iniciarWiFi() {
    rede = WIFI_SSID;
    senha = WIFI_PASSWORD;
    Preferences p;
    if (p.begin("wifi-config", true)) {
        String dados = p.getString("credenciais", "");
        JsonDocument doc;
        if (!deserializeJson(doc, dados) && doc["ssid"].is<const char*>() &&
            doc["senha"].is<const char*>()) {
            rede = doc["ssid"].as<String>();
            senha = doc["senha"].as<String>();
        }
        p.end();
    }
    WiFi.persistent(false);
    WiFi.mode(WIFI_STA);
    WiFi.setAutoReconnect(true);
    WiFi.begin(rede.c_str(), senha.isEmpty() ? nullptr : senha.c_str());
    desconectadoDesde = millis();
}

void atualizarModoAP() {
    if (testePendente) {
        if (millis() - inicioPendente < 1500) return;
        testePendente = false;
        WiFi.setAutoReconnect(false);
        WiFi.mode(WIFI_AP_STA);
        WiFi.disconnect(false, false);
        WiFi.begin(novaRede.c_str(), novaSenha.isEmpty() ? nullptr : novaSenha.c_str());
        inicioTeste = millis();
        testeAtivo = true;
    }
    if (ativacaoPendente && millis() - inicioAtivacao >= 1500) {
        ativacaoPendente = false;
        if (ativarAP()) { estado = "ap"; mensagemWifi = "AP ativo. Acesse 192.168.4.1."; }
        else { estado = "error"; mensagemWifi = "Falha ao ativar AP."; }
    }
    if (encerramentoPendente && millis() - inicioEncerramento >= 60000) {
        encerramentoPendente = false;
        if (WiFi.status() == WL_CONNECTED) {
            WiFi.softAPdisconnect(true);
            WiFi.mode(WIFI_STA);
            apAtivo = false;
            WiFi.setAutoReconnect(true);
        } else {
            retornarAoAP();
            estado = "error"; mensagemWifi = "Nova rede desconectada. Configure novamente.";
        }
    }
    if (testeAtivo) {
        if (WiFi.status() == WL_CONNECTED && WiFi.SSID() == novaRede) {
            JsonDocument doc;
            doc["ssid"] = novaRede;
            doc["senha"] = novaSenha;
            String dados;
            serializeJson(doc, dados);
            Preferences p;
            bool salvo = false;
            if (p.begin("wifi-config", false)) {
                salvo = p.putString("credenciais", dados) == dados.length();
                p.end();
            }
            testeAtivo = false;
            if (salvo) {
                rede = novaRede;
                senha = novaSenha;
                Serial.print("Nova rede salva. IP: ");
                Serial.println(WiFi.localIP());
                estado = "success";
                mensagemWifi = "Rede conectada e salva. IP: " + WiFi.localIP().toString();
                encerramentoPendente = true;
                inicioEncerramento = millis();
            } else {
                retornarAoAP();
                estado = "error"; mensagemWifi = "Falha ao salvar credenciais. Tente novamente.";
                Serial.println("Falha ao salvar credenciais.");
            }
        } else if (millis() - inicioTeste >= 30000) {
            testeAtivo = false;
            retornarAoAP();
            estado = "error"; mensagemWifi = "Falha na conexao. Verifique SSID e senha e tente novamente.";
            Serial.println("Falha na nova rede; configure novamente pelo AP.");
        }
        if (!testeAtivo) { novaSenha = ""; WiFi.setAutoReconnect(!apAtivo); }
        return;
    }
    if (WiFi.status() == WL_CONNECTED) desconectadoDesde = millis();
    else if (!apAtivo && millis() - desconectadoDesde >= 30000) {
        if (ativarAP()) { estado = "ap"; mensagemWifi = "AP ativo. Configure uma nova rede."; }
        desconectadoDesde = millis();
    }
}

void configurarRotasWiFi(WebServer& server) {
    server.on("/api/wifi/ap", HTTP_POST, [&server]() {
        if (!exigirSessaoAdministrativa(server)) return;
        if (apAtivo || ativacaoPendente) {
            server.send(200, "application/json", "{\"mensagem\":\"AP ativo ou em ativacao. Acesse 192.168.4.1.\"}");
            return;
        }
        String chave = ESP32_PASSWORD;
        if (chave.length() < 8 || chave.length() > 63) {
            server.send(400, "application/json", "{\"erro\":\"Senha administrativa invalida para AP.\"}");
            return;
        }
        estado = "activating";
        mensagemWifi = "Ativando ponto de acesso.";
        ativacaoPendente = true;
        inicioAtivacao = millis();
        server.send(202, "application/json", "{\"mensagem\":\"AP sera ativado. Conecte-se a Controle-Acesso-Config.\"}");
    });
    server.on("/api/wifi/config/status", HTTP_GET, [&server]() {
        if (!exigirSessaoAdministrativa(server)) return;
        JsonDocument doc;
        const bool apReal = (WiFi.getMode() & WIFI_AP) != 0;
        doc["estado"] = estado == "idle" && apReal ? String("ap") : estado;
        doc["mensagem"] = estado == "idle" && apReal ? String("AP ativo. Configure uma nova rede.") : mensagemWifi;
        doc["apAtivo"] = apReal;
        doc["ocupado"] = testePendente || testeAtivo || ativacaoPendente;
        doc["conectado"] = WiFi.status() == WL_CONNECTED;
        doc["ssid"] = WiFi.status() == WL_CONNECTED ? WiFi.SSID() : String("");
        doc["segundos"] = testeAtivo ? max(0L, 30L - (long)((millis() - inicioTeste) / 1000)) : 30L;
        doc["ip"] = WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : String("");
        String resposta;
        serializeJson(doc, resposta);
        server.sendHeader("Cache-Control", "no-store");
        server.send(200, "application/json", resposta);
    });
    server.on("/api/wifi/config", HTTP_POST, [&server]() {
        if (!exigirSessaoAdministrativa(server)) return;
        if (!(WiFi.getMode() & WIFI_AP) || testeAtivo || testePendente) {
            server.send(409, "application/json", "{\"erro\":\"Ative o AP e aguarde o teste anterior.\"}");
            return;
        }
        JsonDocument doc;
        if (deserializeJson(doc, server.arg("plain")) ||
            !doc["ssid"].is<const char*>() || !doc["senha"].is<const char*>()) {
            server.send(400, "application/json", "{\"erro\":\"Dados invalidos.\"}");
            return;
        }
        String s = doc["ssid"].as<String>(), p = doc["senha"].as<String>();
        if (!s.length() || s.length() > 32 || (p.length() != 0 && (p.length() < 8 || p.length() > 63))) {
            server.send(400, "application/json", "{\"erro\":\"SSID ou senha invalidos.\"}");
            return;
        }
        encerramentoPendente = false;
        estado = "testing";
        mensagemWifi = "Testando nova rede. Aguarde ate 30 segundos.";
        novaRede = s;
        novaSenha = p;
        apAtivo = true;
        testePendente = true;
        inicioPendente = millis();
        server.send(202, "application/json", "{\"mensagem\":\"Credenciais recebidas. Iniciando teste de conexao.\"}");
    });
}
