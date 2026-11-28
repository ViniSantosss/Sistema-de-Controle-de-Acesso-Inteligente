#pragma once
#include <Arduino.h>
#include "routes/userRoutes.h"
void inicializarHistoricoNFC();
void registrarEventoNFC(ResultadoLeituraNFC resultado, const String& nomeUsuario);
void processarHistoricoNFCPendente();
String obterHistoricoNFCJson();
