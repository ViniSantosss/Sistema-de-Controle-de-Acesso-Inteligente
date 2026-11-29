#include "hardware/doorLock.h"

#include <Arduino.h>
#include <driver/gpio.h>
#include <esp_timer.h>
#include <mutex>

#include "hardware/hardwarePins.h"
#include "secrets.h"

#ifndef RELE_TRANCA_NIVEL_ATIVO
#define RELE_TRANCA_NIVEL_ATIVO LOW
#endif

namespace {

static_assert(RELE_TRANCA_NIVEL_ATIVO == LOW || RELE_TRANCA_NIVEL_ATIVO == HIGH,
              "O nivel ativo do rele precisa ser LOW ou HIGH.");
constexpr auto PINO_TRANCA = static_cast<gpio_num_t>(PIN_RELE_TRANCA);
constexpr int NIVEL_INATIVO = RELE_TRANCA_NIVEL_ATIVO == LOW ? HIGH : LOW;
constexpr uint64_t PULSO_TRANCA_US = 3000000;
esp_timer_handle_t temporizador = nullptr;
std::mutex mutexTranca;
bool trancaHabilitada = false;
bool pulsoEmAndamento = false;

void encerrarPulso(void*) {
    const std::lock_guard<std::mutex> acesso(mutexTranca);
    gpio_set_level(PINO_TRANCA, NIVEL_INATIVO);
    pulsoEmAndamento = false;
    Serial.printf("[RELE] Desativado: nivel %d\n", NIVEL_INATIVO);
}

}

void inicializarTranca() {
    if (gpio_set_level(PINO_TRANCA, NIVEL_INATIVO) != ESP_OK) {
        Serial.println("Falha ao definir nivel inicial da tranca.");
        return;
    }
    if (gpio_set_direction(PINO_TRANCA, GPIO_MODE_OUTPUT) != ESP_OK) {
        Serial.println("Falha ao configurar o GPIO da tranca.");
        return;
    }

    esp_timer_create_args_t configuracao = {};
    configuracao.callback = encerrarPulso;
    configuracao.name = "pulso_tranca";
    if (esp_timer_create(&configuracao, &temporizador) != ESP_OK) {
        Serial.println("Falha ao inicializar o temporizador da tranca.");
        return;
    }
    trancaHabilitada = true;
    Serial.printf("[RELE] GPIO %d, ativo=%d, repouso=%d\n", PIN_RELE_TRANCA, RELE_TRANCA_NIVEL_ATIVO, NIVEL_INATIVO);
}

void liberarTranca() { (void)solicitarLiberacaoTranca(); }

bool solicitarLiberacaoTranca() {
    const std::lock_guard<std::mutex> acesso(mutexTranca);
    if (!trancaHabilitada || pulsoEmAndamento) {
        Serial.println("[RELE] Acionamento recusado: indisponivel ou ocupado.");
        return false;
    }
    if (esp_timer_start_once(temporizador, PULSO_TRANCA_US) != ESP_OK) {
        Serial.println("Falha ao iniciar o pulso da tranca.");
        return false;
    }
    if (gpio_set_level(PINO_TRANCA, RELE_TRANCA_NIVEL_ATIVO) != ESP_OK) {
        esp_timer_stop(temporizador);
        gpio_set_level(PINO_TRANCA, NIVEL_INATIVO);
        return false;
    }
    pulsoEmAndamento = true;
    Serial.printf("[RELE] Acionado: GPIO %d, nivel %d, 3 segundos\n", PIN_RELE_TRANCA, RELE_TRANCA_NIVEL_ATIVO);
    return true;
}

void desenergizarTranca() {
    const std::lock_guard<std::mutex> acesso(mutexTranca);
    trancaHabilitada = false;
    gpio_set_level(PINO_TRANCA, NIVEL_INATIVO);
}
