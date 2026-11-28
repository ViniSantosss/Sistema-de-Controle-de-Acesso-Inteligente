#pragma once
#include <Arduino.h>
#include "routes/userRoutes.h"
void inicializarHistoricoNFC();
void registrarEventoNFC(ResultadoLeituraNFC resultado);
void processarHistoricoNFCPendente();
String obterHistoricoNFCJson();
