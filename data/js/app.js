const usuarioForm = document.getElementById("usuarioForm");

const loginForm = document.getElementById("loginForm");

async function fetchAdministrativo(endpoint, opcoes) {
    const resposta = await fetch(endpoint, opcoes);
    if (resposta.status === 401) {
        window.location.replace("/");
        throw new Error("A sessão administrativa terminou.");
    }
    return resposta;
}

if (loginForm) {
    loginForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const mensagem = document.getElementById("mensagem");
        const usuario = document.getElementById("usuario").value;
        const senha = document.getElementById("senha").value;
        const endpoint = new URL("/api/login", window.location.href);

        try {
            const resposta = await fetch(endpoint, {
                method: "POST",
                headers: {
                    "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
                },
                body: new URLSearchParams({ usuario, senha })
            });
            const corpo = await resposta.text();
            let dados;

            try {
                dados = JSON.parse(corpo);
            } catch (erro) {
                console.error("Resposta inesperada do servidor de login:", {
                    status: resposta.status,
                    contentType: resposta.headers.get("content-type"),
                    corpo: corpo.slice(0, 300),
                    erro
                });
                mensagem.textContent =
                    `O servidor em ${endpoint.origin} respondeu HTTP ${resposta.status} ` +
                    "sem JSON. Atualize o firmware e os arquivos LittleFS do ESP32; " +
                    "atualize a página e tente novamente.";
                return;
            }

            if (!resposta.ok) {
                mensagem.textContent = dados.erro || "Não foi possível entrar.";
                return;
            }

            window.location.replace("/panel.html");
        } catch (erro) {
            console.error("Erro ao realizar login:", erro);
            mensagem.textContent =
                `Não foi possível acessar ${endpoint.origin}/api/login. ` +
                "confirme que o dispositivo e seu navegador estão na mesma rede.";
        }
    });
}

if (usuarioForm) {
    const tipoAcessoInput = document.getElementById("tipoAcesso");
    const validadeCampos = document.getElementById("validadeCampos");
    const dataExpiracaoInput = document.getElementById("dataExpiracao");
    const usuarioIdInput = document.getElementById("usuarioId");
    const botaoCadastro = usuarioForm.querySelector('button[type="submit"]');
    const botaoCancelarEdicao = document.getElementById("cancelarEdicao");

    function atualizarCamposValidade() {
        const temporario = tipoAcessoInput.value.toUpperCase() === "TEMPORARIO";
        validadeCampos.hidden = !temporario;
        dataExpiracaoInput.required = temporario;
        if (!temporario) {
            dataExpiracaoInput.value = "";
        }
    }

    function cancelarEdicaoUsuario() {
        usuarioForm.reset();
        usuarioIdInput.value = "";
        botaoCadastro.textContent = "Cadastrar usuário";
        botaoCancelarEdicao.hidden = true;
        atualizarCamposValidade();
    }

    tipoAcessoInput.addEventListener("change", atualizarCamposValidade);
    botaoCancelarEdicao.addEventListener("click", cancelarEdicaoUsuario);
    atualizarCamposValidade();

    usuarioForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const nome = document.getElementById("nome").value;
        const tipoAcesso = tipoAcessoInput.value.toUpperCase();
        const usuarioId = usuarioIdInput.value;
        const parametros = new URLSearchParams({ nome, tipoAcesso });

        if (tipoAcesso === "TEMPORARIO") {
            parametros.set("dataExpiracao", dataExpiracaoInput.value);
        }

        if (usuarioId) {
            parametros.set("id", usuarioId);
        }

        try {
            const resposta = await fetchAdministrativo(
                `/api/usuarios?${parametros.toString()}`,
                {
                    method: usuarioId ? "PUT" : "POST"
                }
            );

            const dados = await resposta.json();

            const mensagem = document.getElementById("mensagem");

            if (!resposta.ok) {
                mensagem.textContent = dados.erro;
                return;
            }

            mensagem.textContent = dados.mensagem;

            cancelarEdicaoUsuario();
            await carregarUsuarios();

        } catch (erro) {
            console.error("Erro ao cadastrar usuário:", erro);
            document.getElementById("mensagem").textContent =
                "Não foi possível salvar o usuário. Verifique a conexão com o dispositivo.";
        }
    });
}

function escaparHtml(valor) {
    return String(valor).replace(/[&<>"']/g, caractere => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[caractere]);
}

async function carregarUsuarios() {
    try {
        const resposta = await fetchAdministrativo("/api/usuarios");

        const usuarios = await resposta.json();

        const lista = document.getElementById("listaUsuarios");

        if (!lista) {
            return;
        }

        lista.innerHTML = "";

        usuarios.forEach(usuario => {

            const linha = document.createElement("tr");
            const nome = escaparHtml(usuario.nome);
            const credencial = escaparHtml(usuario.credencialNfc || "Não cadastrada");
            const tipoAcesso = escaparHtml(usuario.tipoAcesso);
            const validade = usuario.tipoAcesso === "TEMPORARIO"
                ? usuario.dataExpiracaoFormatada
                    ? usuario.expirado
                        ? `Expirado em ${escaparHtml(usuario.dataExpiracaoFormatada)}`
                        : usuario.validadeVerificavel
                            ? `Válido até ${escaparHtml(usuario.dataExpiracaoFormatada)}`
                            : `Definido até ${escaparHtml(usuario.dataExpiracaoFormatada)}; horário não sincronizado`
                    : "Validade não configurada"
                : "Sem expiração";
            const statusUsuario = !usuario.ativo
                ? "Desativado"
                : usuario.expirado
                    ? "Expirado"
                    : usuario.tipoAcesso === "TEMPORARIO" &&
                        !usuario.validadeVerificavel
                        ? "Validade não verificável"
                    : "Ativo";

            linha.innerHTML = `
                <td data-label="Nome">${nome}</td>

                <td data-label="Credencial">${credencial}</td>

                <td data-label="Acesso">${tipoAcesso}</td>

                <td data-label="Validade">${validade}</td>

                <td data-label="Status">
                    <span class="${usuario.expirado ? "user-expired" : ""}">
                        ${statusUsuario}
                    </span>
                </td>

                <td class="user-actions-cell" data-label="Ações">
                    <div class="user-actions">
                        <button
                            type="button"
                            class="button-edit"
                            onclick="editarUsuario(${usuario.id})"
                        >
                            Editar
                        </button>

    ${
        usuario.ativo
            ? `
                <button
                    type="button"
                    class="button-key"
                    onclick="atribuirChaveNFC(${usuario.id}, ${Boolean(usuario.credencialNfc)})"
                >
                    ${usuario.credencialNfc ? "Alterar chave" : "Atribuir chave"}
                </button>

                <button
                    type="button"
                    class="button-disable"
                    onclick="desativarUsuario(${usuario.id})"
                >
                    Desativar
                </button>
              `
            : ""
    }

    <button
        class="button-delete"
        type="button"
        onclick="excluirUsuario(${usuario.id})"
    >
        Excluir
    </button>

</div>
                </td>
            `;

            lista.appendChild(linha);
        });

    } catch (erro) {
        console.error("Erro ao carregar usuários:", erro);
    }
}

async function editarUsuario(id) {
    try {
        const resposta = await fetchAdministrativo("/api/usuarios");
        if (!resposta.ok) {
            throw new Error(`Falha ao carregar usuários: HTTP ${resposta.status}`);
        }

        const usuarios = await resposta.json();
        const usuario = usuarios.find(item => item.id === id);
        if (!usuario) {
            throw new Error("Usuário não encontrado.");
        }

        document.getElementById("usuarioId").value = usuario.id;
        document.getElementById("nome").value = usuario.nome;
        document.getElementById("tipoAcesso").value =
            usuario.tipoAcesso.toLowerCase();
        document.getElementById("dataExpiracao").value =
            usuario.dataExpiracao || "";
        document.getElementById("tipoAcesso").dispatchEvent(
            new Event("change")
        );

        document.querySelector('#usuarioForm button[type="submit"]').textContent =
            "Salvar alterações";
        document.getElementById("cancelarEdicao").hidden = false;
        document.getElementById("usuarioForm").scrollIntoView({
            behavior: "smooth",
            block: "center"
        });
    } catch (erro) {
        console.error("Erro ao iniciar edição do usuário:", erro);
    }
}

let vinculacaoEmCurso = false;
let temporizadorFeedbackNFC;
async function atribuirChaveNFC(id, substituir) {
    if (vinculacaoEmCurso) return;
    vinculacaoEmCurso = true;
    const painel = document.getElementById("nfcFeedback");
    const mensagem = document.getElementById("nfcFeedbackMessage");
    const confirmar = document.getElementById("nfcConfirmar");
    const cancelar = document.getElementById("nfcCancelar");
    clearTimeout(temporizadorFeedbackNFC);
    painel.hidden = false;
    painel.dataset.estado = "waiting";
    painel.scrollIntoView({block: "nearest", behavior: "smooth"});
    try {
        if (substituir) {
            mensagem.textContent = "Deseja alterar o cartão registrado? A chave anterior só será substituída após uma leitura válida.";
            confirmar.hidden = cancelar.hidden = false;
            const aceitou = await new Promise(resolve => {
                confirmar.onclick = () => resolve(true);
                cancelar.onclick = () => resolve(false);
            });
            confirmar.hidden = cancelar.hidden = true;
            if (!aceitou) { painel.hidden = true; return; }
        }
        mensagem.textContent = "Iniciando leitura NFC...";
        const resposta = await fetchAdministrativo(`/api/usuarios/aguardar-chave?id=${id}&substituir=${substituir ? 1 : 0}`, {method: "POST", signal: AbortSignal.timeout(8000)});
        const dados = await resposta.json();
        if (!resposta.ok) throw new Error(dados.erro || "Falha ao iniciar leitura.");
        const limite = Date.now() + 45000;
        while (Date.now() < limite) {
            try {
                const r = await fetchAdministrativo("/api/usuarios/aguardar-chave", {cache: "no-store", signal: AbortSignal.timeout(4000)});
                if (!r.ok) throw new Error("Falha na consulta.");
                const status = await r.json();
                if (status.operacao !== dados.operacao) {
                    mensagem.textContent = "Outra operação NFC foi iniciada.";
                    painel.dataset.estado = "error";
                    return;
                }
                if (status.estado === "waiting") {
                    mensagem.textContent = `Aproxime o cartão do leitor. Restam ${Math.max(0, status.segundos)} segundos.`;
                } else {
                    const textos = {success: "Cartão vinculado com sucesso!", duplicate: "Este cartão já pertence a outro usuário.", timeout: "Tempo esgotado. Nenhum cartão foi registrado.", cancelled: "Vinculação interrompida.", error: "Não foi possível salvar o cartão."};
                    mensagem.textContent = textos[status.estado] || "Operação encerrada sem confirmação.";
                    painel.dataset.estado = status.estado === "success" ? "success" : "error";
                    await carregarUsuarios();
                    return;
                }
            } catch (erro) {
                mensagem.textContent = "Aguardando comunicação com o ESP32...";
            }
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        throw new Error("Não foi possível confirmar o resultado. Atualize a lista de usuários.");
    } catch (erro) {
        painel.dataset.estado = "error";
        mensagem.textContent = erro.message;
    } finally {
        confirmar.hidden = cancelar.hidden = true;
        vinculacaoEmCurso = false;
        if (painel.dataset.estado === "success") {
            temporizadorFeedbackNFC = setTimeout(() => { painel.hidden = true; }, 5000);
        }
    }
}

async function desativarUsuario(id) {
    try {
        const resposta = await fetchAdministrativo(
            `/api/usuarios/desativar?id=${id}`,
            {
                method: "POST"
            }
        );

        const dados = await resposta.json();

        if (!resposta.ok) {
            document.getElementById("mensagem").textContent = dados.erro;
            return;
        }

        carregarUsuarios();

    } catch (erro) {
        console.error("Erro ao desativar usuário:", erro);
    }
}


async function excluirUsuario(id) {
    try {
        const resposta = await fetchAdministrativo(
            `/api/usuarios?id=${id}`,
            {
                method: "DELETE"
            }
        );

        const dados = await resposta.json();

        if (!resposta.ok) {
            document.getElementById("mensagem").textContent = dados.erro;
            return;
        }

        carregarUsuarios();

    } catch (erro) {
        console.error("Erro ao excluir usuário:", erro);
    }
}

async function carregarPainel() {
    const totalUsuarios = document.getElementById("totalUsuarios");
    const usuariosAtivos = document.getElementById("usuariosAtivos");
    const usuariosDesativados = document.getElementById("usuariosDesativados");

    try {
        const respostaUsuarios = await fetchAdministrativo("/api/usuarios");
        if (!respostaUsuarios.ok) {
            throw new Error(`Falha ao carregar usuários: HTTP ${respostaUsuarios.status}`);
        }
        const usuarios = await respostaUsuarios.json();

        const total = usuarios.length;
        const ativos = usuarios.filter(usuario => usuario.ativo).length;
        const desativados = usuarios.filter(usuario => !usuario.ativo).length;

        if (totalUsuarios) {
            totalUsuarios.textContent = total;
        }

        if (usuariosAtivos) {
            usuariosAtivos.textContent = ativos;
        }

        if (usuariosDesativados) {
            usuariosDesativados.textContent = desativados;
        }
    } catch (erro) {
        console.error("Erro ao carregar usuários do painel:", erro);
    }
}

async function carregarStatusRede() {
    const wifiStatus = document.getElementById("wifiStatus");
    const painelWifi = document.getElementById("painelWifi");
    const wifiSsid = document.getElementById("wifiSsid");
    const painelSsid = document.getElementById("painelSsid");
    const ip = document.getElementById("ip");
    const painelIp = document.getElementById("painelIp");

    try {
        const respostaStatus = await fetchAdministrativo("/api/status");
        if (!respostaStatus.ok) {
            throw new Error(`Falha ao carregar status da rede: HTTP ${respostaStatus.status}`);
        }
        const status = await respostaStatus.json();

        const estadoWifi = status.wifi ? "Conectado" : "Desconectado";
        if (painelWifi) {
            painelWifi.textContent = estadoWifi;
        }
        if (wifiStatus) {
            wifiStatus.textContent = estadoWifi;
        }
        const nomeRede = status.wifi && status.ssid
            ? status.ssid
            : "Não conectado";
        if (wifiSsid) {
            wifiSsid.textContent = nomeRede;
        }
        if (painelSsid) {
            painelSsid.textContent = nomeRede;
        }
        if (painelIp) {
            painelIp.textContent = status.ip;
        }
        if (ip) {
            ip.textContent = status.ip;
        }
    } catch (erro) {
        console.error("Erro ao carregar status da rede:", erro);
    }
}

const deepSleepButton = document.getElementById("ativarDeepSleep");

if (deepSleepButton) {
    const deepSleepStatus = document.getElementById("deepSleepStatus");
    const deepSleepMessage = document.getElementById("deepSleepMessage");
    const deepSleepControl = document.getElementById("deepSleepControl");

    const intervaloDeepSleep = document.getElementById("intervaloDeepSleep");
    if (intervaloDeepSleep) {
        fetchAdministrativo("/api/deep-sleep").then(r => {
            if (!r.ok) throw new Error("Falha ao consultar intervalo");
            return r.json();
        }).then(dados => {
            intervaloDeepSleep.value = String(dados.segundos);
        }).catch(console.error);
    }

    deepSleepButton.addEventListener("click", async function () {
        deepSleepButton.disabled = true;
        deepSleepButton.textContent = "Ativando Deep Sleep...";
        deepSleepMessage.textContent = "";
        deepSleepMessage.classList.remove("is-error");

        try {
            const resposta = await fetchAdministrativo("/api/deep-sleep", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({segundos: Number(intervaloDeepSleep.value)})
            });
            const dados = await resposta.json();

            if (!resposta.ok) {
                throw new Error(dados.erro || "Não foi possível ativar o Deep Sleep.");
            }

            deepSleepStatus.classList.remove("is-off");
            deepSleepStatus.classList.add("is-on");
            deepSleepStatus.innerHTML = `
                <span class="deep-sleep-status-dot" aria-hidden="true"></span>
                Ligado
            `;
            deepSleepControl.classList.add("is-on");
            deepSleepButton.textContent = "Deep Sleep ligado";
            deepSleepMessage.textContent =
                `O ESP32 consultará o Telegram a cada ${dados.segundos} segundos. Envie /acordar para retornar.`;
        } catch (erro) {
            console.error("Erro ao ativar Deep Sleep:", erro);
            deepSleepButton.disabled = false;
            deepSleepButton.textContent = "Ativar Deep Sleep";
            deepSleepMessage.textContent = erro.message;
            deepSleepMessage.classList.add("is-error");
        }
    });
}

async function carregarPerformance() {
    try {
        const resposta = await fetchAdministrativo("/api/performance");
        const performance = await resposta.json();

        const tempoResposta = document.getElementById("tempoResposta");
        const core0 = document.getElementById("core0");
        const core1 = document.getElementById("core1");
        const flash = document.getElementById("flash");
        const ram = document.getElementById("ram");
        
        if (tempoResposta) {
            tempoResposta.textContent = performance.tempoResposta.toFixed(1);
        }
        
        if (core0) {
            core0.textContent = performance.core0.toFixed(1);
        }

        if (core1) {
            core1.textContent = performance.core1.toFixed(1);
        }

        if (flash) {
            const usadaMB =
                performance.flashUsada / 1024 / 1024;

            const totalMB =
                performance.flashTotal / 1024 / 1024;

            const porcentagem =
                (performance.flashUsada /
                    performance.flashTotal) * 100;

            flash.textContent =
                `${usadaMB.toFixed(2)} MB / ` +
                `${totalMB.toFixed(2)} MB ` +
                `(${porcentagem.toFixed(1)}%)`;
        }

        if (ram) {
            const usadaMB =
                performance.ramUsada / 1024 / 1024;

            const totalMB =
                performance.ramTotal / 1024 / 1024;

            const porcentagem =
                (performance.ramUsada /
                    performance.ramTotal) * 100;

            ram.textContent =
                `${usadaMB.toFixed(2)} MB / ` +
                `${totalMB.toFixed(2)} MB ` +
                `(${porcentagem.toFixed(1)}%)`;
        }

    } catch (erro) {
        console.error("Erro ao carregar performance:", erro);
    }
}

if (document.getElementById("tempoResposta")) {
    carregarPerformance();
    setInterval(carregarPerformance, 1000);
}

async function carregarTelemetriaPerformance() {
    try {
        const resposta = await fetchAdministrativo("/api/performance/telemetria", {
            cache: "no-store"
        });
        if (!resposta.ok) {
            throw new Error(`Falha ao carregar telemetria: HTTP ${resposta.status}`);
        }

        const telemetria = await resposta.json();
        const totalTasks = document.getElementById("systemTaskCount");
        const core0Count = document.getElementById("core0TaskCount");
        const core1Count = document.getElementById("core1TaskCount");
        const core0List = document.getElementById("core0TaskList");
        const core1List = document.getElementById("core1TaskList");
        const metricsBody = document.getElementById("functionMetricsBody");

        if (totalTasks) {
            totalTasks.textContent = telemetria.tasksSistema;
        }

        for (const [core, list, count] of [
            [0, core0List, core0Count],
            [1, core1List, core1Count]
        ]) {
            const tasks = telemetria.tarefasAplicacao.filter(
                tarefa => tarefa.core === core
            );
            if (count) {
                count.textContent = tasks.length;
            }
            if (list) {
                list.replaceChildren();
                for (const tarefa of tasks) {
                    const item = document.createElement("li");
                    item.textContent = tarefa.nome;
                    list.appendChild(item);
                }
            }
        }

        if (metricsBody) {
            metricsBody.replaceChildren();
            for (const metrica of telemetria.funcoes) {
                const row = document.createElement("tr");
                const values = [
                    metrica.nome,
                    metrica.chamadas,
                    metrica.minimoUs,
                    metrica.medioUs,
                    metrica.maximoUs
                ];
                for (const [index, value] of values.entries()) {
                    const cell = document.createElement("td");
                    cell.textContent = index < 2
                        ? value.toLocaleString("pt-BR")
                        : (value / 1000).toFixed(3);
                    row.appendChild(cell);
                }
                metricsBody.appendChild(row);
            }
        }
    } catch (erro) {
        console.error("Erro ao carregar telemetria de performance:", erro);
    }
}

if (document.getElementById("functionMetricsBody")) {
    carregarTelemetriaPerformance();
    setInterval(carregarTelemetriaPerformance, 5000);
}

const doorHistoryCanvas = document.getElementById("doorHistoryChart");

if (doorHistoryCanvas) {
    const doorHistoryMessage = document.getElementById("doorHistoryMessage");
    const doorCurrentState = document.getElementById("doorCurrentState");
    let doorHistoryData = null;

    function desenharHistoricoPorta() {
        if (!doorHistoryData || !doorHistoryData.horarioConfiavel) {
            return;
        }

        const contexto = doorHistoryCanvas.getContext("2d");
        const largura = doorHistoryCanvas.clientWidth;
        const altura = doorHistoryCanvas.clientHeight;
        if (!contexto || largura === 0 || altura === 0) {
            return;
        }

        const escala = window.devicePixelRatio || 1;
        doorHistoryCanvas.width = largura * escala;
        doorHistoryCanvas.height = altura * escala;
        contexto.scale(escala, escala);
        contexto.clearRect(0, 0, largura, altura);

        const margem = { esquerda: 58, direita: 14, superior: 12, inferior: 34 };
        const graficoLargura = largura - margem.esquerda - margem.direita;
        const graficoAltura = altura - margem.superior - margem.inferior;
        const agora = doorHistoryData.agora;
        const inicio = agora - 24 * 60 * 60;
        const eventos = doorHistoryData.eventos
            .filter(evento =>
                Number.isFinite(evento.timestamp) &&
                typeof evento.portaAberta === "boolean"
            )
            .sort((a, b) => a.timestamp - b.timestamp);
        const anteriores = eventos.filter(evento => evento.timestamp <= inicio);
        const recentes = eventos.filter(evento => evento.timestamp > inicio);
        const estadoInicial = anteriores.length
            ? anteriores[anteriores.length - 1]
            : null;
        const yEstado = aberta =>
            margem.superior + (aberta ? 0 : graficoAltura);
        const xTempo = timestamp =>
            margem.esquerda +
            ((timestamp - inicio) / (24 * 60 * 60)) * graficoLargura;

        contexto.font = "12px sans-serif";
        contexto.textBaseline = "middle";
        contexto.fillStyle = "#71858a";
        contexto.strokeStyle = "#dce9e7";
        contexto.lineWidth = 1;

        [true, false].forEach(aberta => {
            const y = yEstado(aberta);
            contexto.beginPath();
            contexto.moveTo(margem.esquerda, y);
            contexto.lineTo(largura - margem.direita, y);
            contexto.stroke();
            contexto.textAlign = "right";
            contexto.fillText(aberta ? "Aberta" : "Fechada", margem.esquerda - 9, y);
        });

        contexto.textAlign = "center";
        contexto.textBaseline = "top";
        for (let hora = 0; hora <= 24; hora += 6) {
            const x = margem.esquerda + (hora / 24) * graficoLargura;
            const instante = new Date((inicio + hora * 60 * 60) * 1000);
            const rotulo = instante.toLocaleTimeString("pt-BR", {
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "America/Sao_Paulo"
            });
            contexto.beginPath();
            contexto.moveTo(x, margem.superior);
            contexto.lineTo(x, altura - margem.inferior);
            contexto.stroke();
            contexto.fillText(rotulo, x, altura - margem.inferior + 8);
        }

        const pontos = [];
        if (estadoInicial) {
            pontos.push({ timestamp: inicio, portaAberta: estadoInicial.portaAberta });
        }
        pontos.push(...recentes);

        if (pontos.length === 0) {
            return;
        }

        contexto.strokeStyle = "#278a70";
        contexto.lineWidth = 3;
        contexto.lineJoin = "round";
        contexto.beginPath();
        let anterior = pontos[0];
        contexto.moveTo(xTempo(anterior.timestamp), yEstado(anterior.portaAberta));

        for (let i = 1; i < pontos.length; i++) {
            const atual = pontos[i];
            contexto.lineTo(xTempo(atual.timestamp), yEstado(anterior.portaAberta));
            contexto.lineTo(xTempo(atual.timestamp), yEstado(atual.portaAberta));
            anterior = atual;
        }

        contexto.lineTo(xTempo(agora), yEstado(anterior.portaAberta));
        contexto.stroke();
    }

    async function carregarHistoricoPorta() {
        try {
            const resposta = await fetchAdministrativo("/api/historico-sensor", { cache: "no-store" });
            const dados = await resposta.json();
            if (!resposta.ok) {
                throw new Error(dados.erro || "Não foi possível carregar o histórico.");
            }

            if (!dados.disponivel) {
                throw new Error("O armazenamento do histórico não está disponível.");
            }

            doorHistoryData = dados;
            if (!dados.horarioConfiavel) {
                doorHistoryMessage.textContent =
                    "Histórico indisponível: o relógio do ESP32 ainda não foi sincronizado. Nenhum horário foi estimado.";
                doorCurrentState.textContent = "";
                const contexto = doorHistoryCanvas.getContext("2d");
                contexto.clearRect(0, 0, doorHistoryCanvas.width, doorHistoryCanvas.height);
                return;
            }

            const eventos = dados.eventos.filter(evento =>
                Number.isFinite(evento.timestamp) &&
                typeof evento.portaAberta === "boolean"
            );
            const estadoAtual = eventos.length
                ? eventos[eventos.length - 1].portaAberta
                : null;
            doorCurrentState.textContent = estadoAtual === null
                ? "Ainda não há medições com horário confiável."
                : `Último estado registrado: porta ${estadoAtual ? "aberta" : "fechada"}.`;

            if (!eventos.length) {
                doorHistoryMessage.textContent =
                    "Ainda não há histórico suficiente. Aguardando a primeira leitura confiável do sensor.";
            } else if (!dados.completo) {
                doorHistoryMessage.textContent =
                    "Histórico parcial: o limite local de armazenamento foi atingido e pode haver mudanças não exibidas.";
            } else if (eventos.length < 2) {
                doorHistoryMessage.textContent =
                    "Histórico inicial: ainda não há mudanças de estado suficientes; a linha mostra a última leitura.";
            } else {
                doorHistoryMessage.textContent =
                    "Histórico das últimas 24 horas, preservado no dispositivo após reinicializações.";
            }

            desenharHistoricoPorta();
        } catch (erro) {
            console.error("Erro ao carregar histórico do sensor:", erro);
            doorHistoryMessage.textContent = erro.message;
            doorCurrentState.textContent = "";
        }
    }

    carregarHistoricoPorta();
    setInterval(carregarHistoricoPorta, 30000);
    window.addEventListener("resize", desenharHistoricoPorta);
}

const otaForm = document.getElementById("otaForm");

if (otaForm) {
    const otaFirmware = document.getElementById("otaFirmware");
    const otaSubmit = document.getElementById("otaSubmit");
    const otaProgress = document.getElementById("otaProgress");
    const otaMessage = document.getElementById("otaMessage");

    otaForm.addEventListener("submit", function (event) {
        event.preventDefault();

        const arquivo = otaFirmware.files[0];
        if (!arquivo) {
            otaMessage.textContent = "Selecione um arquivo de firmware .bin.";
            otaMessage.classList.add("is-error");
            return;
        }

        if (!arquivo.name.toLowerCase().endsWith(".bin")) {
            otaMessage.textContent = "O arquivo selecionado deve ter extensão .bin.";
            otaMessage.classList.add("is-error");
            return;
        }

        const corpo = new FormData();
        corpo.append("firmware", arquivo);

        const requisicao = new XMLHttpRequest();
        requisicao.open("POST", "/api/ota");
        requisicao.withCredentials = true;

        otaSubmit.disabled = true;
        otaProgress.hidden = false;
        otaProgress.value = 0;
        otaMessage.classList.remove("is-error");
        otaMessage.textContent = "Enviando e gravando firmware...";

        requisicao.upload.addEventListener("progress", evento => {
            if (evento.lengthComputable) {
                otaProgress.value = (evento.loaded / evento.total) * 100;
                otaMessage.textContent =
                    `Enviando firmware: ${otaProgress.value.toFixed(0)}%.`;
            }
        });

        requisicao.addEventListener("load", () => {
            if (requisicao.status === 401) {
                window.location.replace("/");
                return;
            }
            let dados;
            try {
                dados = JSON.parse(requisicao.responseText);
            } catch (erro) {
                console.error("Resposta OTA inválida:", erro);
                otaMessage.textContent =
                    `Resposta inválida do ESP32 (HTTP ${requisicao.status}).`;
                otaMessage.classList.add("is-error");
                otaSubmit.disabled = false;
                return;
            }

            if (requisicao.status < 200 || requisicao.status >= 300) {
                otaMessage.textContent =
                    dados.erro || `Falha na atualização (HTTP ${requisicao.status}).`;
                otaMessage.classList.add("is-error");
                otaSubmit.disabled = false;
                return;
            }

            otaProgress.value = 100;
            otaMessage.textContent =
                `${dados.mensagem} Aguarde o dispositivo reiniciar e recarregue a página.`;
        });

        requisicao.addEventListener("error", () => {
            otaMessage.textContent =
                "Falha de comunicação durante a atualização. Verifique se o ESP32 ainda está acessível.";
            otaMessage.classList.add("is-error");
            otaSubmit.disabled = false;
        });

        requisicao.addEventListener("abort", () => {
            otaMessage.textContent = "Envio da atualização cancelado.";
            otaMessage.classList.add("is-error");
            otaSubmit.disabled = false;
        });

        requisicao.send(corpo);
    });
}

if (document.getElementById("listaUsuarios")) {
    carregarUsuarios();
    setInterval(carregarUsuarios, 60000);
}

if (document.getElementById("totalUsuarios")) {
    carregarPainel();
}

async function carregarLogsSistema() {
    const logs = document.getElementById("systemLogs");
    const mensagem = document.getElementById("logsMessage");
    if (!logs) {
        return;
    }

    try {
        const resposta = await fetchAdministrativo("/api/logs", { cache: "no-store" });
        if (!resposta.ok) {
            throw new Error(resposta.status === 401
                ? "Entre como administrador para consultar os logs."
                : `Falha ao carregar os logs: HTTP ${resposta.status}`);
        }
        logs.textContent = await resposta.text() || "Nenhum log registrado.";
        if (mensagem) {
            mensagem.textContent = "";
        }
        logs.scrollTop = logs.scrollHeight;
    } catch (erro) {
        logs.textContent = "";
        if (mensagem) {
            mensagem.textContent = erro.message;
            mensagem.classList.add("is-error");
        }
        console.error("Erro ao carregar logs do sistema:", erro);
    }
}

if (document.getElementById("systemLogs")) {
    carregarLogsSistema();
    setInterval(carregarLogsSistema, 5000);
}

if (
    document.getElementById("wifiStatus") ||
    document.getElementById("painelWifi") ||
    document.getElementById("wifiSsid") ||
    document.getElementById("painelSsid")
) {
    carregarStatusRede();
}

const wifiConfigForm = document.getElementById("wifiConfigForm");
if (wifiConfigForm) {
    const mensagem = document.getElementById("wifiConfigMessage");
    const botao = wifiConfigForm.querySelector("button");
    const ativar = document.getElementById("ativarWifiAP");
    const indicador = document.getElementById("wifiAPStatus");
    const viaAP = location.hostname === "192.168.4.1";
    let ap = viaAP, enviando = false, consultando = false, revisao = 0, erroLocal = "";
    ativar.hidden = viaAP;
    function mostrarWifi(texto, estado) {
        mensagem.textContent = texto;
        mensagem.dataset.estado = estado;
    }
    async function consultarWifi() {
        if (consultando || enviando) return;
        consultando = true;
        const atual = revisao;
        try {
            const r = await fetchAdministrativo("/api/wifi/config/status", {cache: "no-store", signal: AbortSignal.timeout(5000)});
            if (!r.ok) throw new Error("HTTP " + r.status);
            const d = await r.json();
            if (atual !== revisao || enviando) return;
            ap = viaAP || d.apAtivo === true;
            ativar.hidden = ap;
            ativar.disabled = !!d.ocupado;
            botao.disabled = !ap || !!d.ocupado || d.estado === "testing";
            indicador.textContent = ap ? "Ponto de acesso ativo" : "Ponto de acesso desativado";
            document.getElementById("wifiStatus").textContent = d.conectado ? "Conectado" : "Desconectado";
            document.getElementById("wifiSsid").textContent = d.ssid || "--";
            document.getElementById("ip").textContent = d.ip || (ap ? "192.168.4.1" : "--");
            if (erroLocal) { mostrarWifi(erroLocal, "error"); return; }
            let texto = d.mensagem;
            if (d.estado === "testing") texto = "Tentando conectar à nova rede. Restam até " + d.segundos + " segundos.";
            if (d.estado === "success" && d.apAtivo) texto += " O AP será desligado após o período de transição. Acesse o novo IP.";
            mostrarWifi(texto, d.estado);
        } catch (e) {
            if (atual === revisao && !enviando) mostrarWifi("Sem resposta do ESP32. Reconecte-se ao AP; o teste pode continuar em andamento.", "error");
        } finally { consultando = false; }
    }
    async function enviar(url, dados) {
        if (enviando) return;
        enviando = true; revisao++; erroLocal = "";
        botao.disabled = ativar.disabled = true;
        mostrarWifi(url.endsWith("/ap") ? "Solicitando ativação do AP..." : "Enviando credenciais ao ESP32...", "testing");
        try {
            const r = await fetchAdministrativo(url, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(dados), signal:AbortSignal.timeout(8000)});
            const d = await r.json();
            if (!r.ok) { erroLocal = d.erro || "Solicitação recusada."; throw new Error(erroLocal); }
            mostrarWifi(d.mensagem, "testing");
        } catch(e) {
            mostrarWifi(erroLocal || "Envio sem confirmação. Consultando o estado do ESP32...", "error");
        } finally {
            enviando = false;
            consultarWifi();
        }
    }
    ativar.addEventListener("click", () => enviar("/api/wifi/ap", {}));
    wifiConfigForm.addEventListener("submit", e => {
        e.preventDefault();
        enviar("/api/wifi/config", {ssid:document.getElementById("novoSSID").value, senha:document.getElementById("novaSenhaWifi").value});
    });
    consultarWifi();
    setInterval(consultarWifi, 1500);
}

const sensorConfigForm = document.getElementById("sensorConfigForm");
if (sensorConfigForm) {
    const campos = ["portaIntervalo", "portaConfirmacao", "nfcIntervalo", "nfcTimeout"];
    const mensagem = document.getElementById("sensorConfigMessage");
    const botao = sensorConfigForm.querySelector("button");
    async function carregarConfigSensores() {
        try {
            const resposta = await fetchAdministrativo("/api/sensores/config");
            if (!resposta.ok) throw new Error("Falha ao carregar configurações.");
            const dados = await resposta.json();
            campos.forEach(campo => document.getElementById(campo).value = dados[campo]);
            botao.disabled = false;
        } catch (erro) { mensagem.textContent = erro.message; }
    }
    sensorConfigForm.addEventListener("submit", async evento => {
        evento.preventDefault();
        botao.disabled = true;
        try {
            const dados = {};
            campos.forEach(campo => dados[campo] = Number(document.getElementById(campo).value));
            const resposta = await fetchAdministrativo("/api/sensores/config", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify(dados)
            });
            const resultado = await resposta.json();
            if (!resposta.ok) throw new Error(resultado.erro);
            mensagem.textContent = resultado.mensagem;
        } catch (erro) { mensagem.textContent = erro.message; }
        finally { botao.disabled = false; }
    });
    carregarConfigSensores();
}

(() => {
 const canvas=document.getElementById("nfcHistoryChart"); if(!canvas)return;
 const ctx=canvas.getContext("2d"), tip=document.getElementById("nfcTooltip"), zoom=document.getElementById("nfcZoom"), msg=document.getElementById("nfcHistoryMessage");
 const motivos=["Chave vinculada","Acesso permitido","Cartão não identificado","Cartão expirado","Usuário desativado","Validade não verificável"], cores=["#3979b7","#278a70","#b83c39"];
 let dados=null,pontos=[],ocupado=false;
 function mostrar(ev){
 const rect=canvas.getBoundingClientRect(),x=(ev.clientX-rect.left)*canvas.width/rect.width,y=(ev.clientY-rect.top)*canvas.height/rect.height;
 let p=pontos.reduce((a,b)=>Math.hypot(b.x-x,b.y-y)<Math.hypot(a.x-x,a.y-y)?b:a,{x:Infinity,y:Infinity});
 if(Math.hypot(p.x-x,p.y-y)>18){tip.hidden=true;return;}
 tip.replaceChildren();
 const linhas=["Usuário: "+(p.nome||(p.tipo===2?"Desconhecido":"Não registrado no histórico")), (p.tipo>=2?"Motivo do bloqueio: ":"Evento: ")+motivos[p.tipo],"Data e hora: "+new Date(p.timestamp*1000).toLocaleString("pt-BR")];
 for(const texto of linhas){const div=document.createElement("div");div.textContent=texto;tip.append(div);}
 tip.hidden=false; const frame=canvas.parentElement.getBoundingClientRect();
 tip.style.left=Math.max(4,Math.min(ev.clientX-frame.left+12,frame.width-tip.offsetWidth-4))+"px";
 tip.style.top=Math.max(4,ev.clientY-frame.top-tip.offsetHeight-10)+"px";
 }
 canvas.addEventListener("pointermove",mostrar);canvas.addEventListener("click",mostrar);canvas.addEventListener("pointerleave",()=>tip.hidden=true);
 function desenhar(){
 if(!dados)return; const janela=Number(zoom.value), W=canvas.width,H=canvas.height,L=155,R=W-24;
 ctx.clearRect(0,0,W,H);ctx.font="14px sans-serif";pontos=[];
 const nomes=["Chaves vinculadas","Acessos permitidos","Acessos bloqueados"];
 for(let k=0;k<3;k++){let y=45+k*70;ctx.fillStyle=cores[k];ctx.fillText(nomes[k],8,y+5);ctx.strokeStyle="#c9ded9";ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(R,y);ctx.stroke();}
 for(let k=0;k<=6;k++){let x=L+(R-L)*k/6;ctx.strokeStyle="#dce8e6";ctx.beginPath();ctx.moveTo(x,15);ctx.lineTo(x,H-35);ctx.stroke();ctx.fillStyle="#536e72";ctx.textAlign=k===0?"left":k===6?"right":"center";ctx.fillText(new Date((dados.agora-janela+k*janela/6)*1000).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}),x,H-12);}ctx.textAlign="left";
 for(const [timestamp,tipo,nome] of dados.eventos){if(timestamp<dados.agora-janela)continue;let k=Math.min(tipo,2),x=L+(R-L)*(timestamp-dados.agora+janela)/janela,base=45+k*70,y=base;
 const offsets=[0,-15,15,-30,30];let livre=false;
 for(let dx of [0,-15,15,-30,30,-45,45,-60,60]){for(let dy of offsets){let xx=Math.max(L+7,Math.min(R-7,x+dx)),yy=base+dy;if(!pontos.some(p=>Math.hypot(p.x-xx,p.y-yy)<14)){x=xx;y=yy;livre=true;break;}}if(livre)break;}
 pontos.push({x,y,timestamp,tipo,nome});}
 for(let k=0;k<3;k++){
 const serie=pontos.filter(p=>Math.min(p.tipo,2)===k).sort((a,b)=>a.timestamp-b.timestamp);
 if(serie.length<2)continue;
 ctx.strokeStyle=cores[k];ctx.lineWidth=2;ctx.lineJoin="round";ctx.beginPath();
 serie.forEach((p,i)=>i===0?ctx.moveTo(p.x,p.y):ctx.lineTo(p.x,p.y));ctx.stroke();
 }
 for(const p of pontos){ctx.fillStyle=cores[Math.min(p.tipo,2)];ctx.strokeStyle="#fff";ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(p.x,p.y,6,0,Math.PI*2);ctx.fill();ctx.stroke();}
 }
 zoom.addEventListener("change",()=>{tip.hidden=true;desenhar();});
 async function atualizar(){if(ocupado)return;ocupado=true;try{const r=await fetchAdministrativo("/api/historico-nfc",{cache:"no-store",signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error();const d=await r.json();if(!d.disponivel||!d.horarioConfiavel){msg.textContent="Histórico indisponível ou relógio não sincronizado.";return;}dados=d;const totais=[0,0,0];for(const ev of d.eventos)totais[Math.min(ev[1],2)]++;["nfcLinked","nfcAllowed","nfcDenied"].forEach((id,k)=>document.getElementById(id).textContent=totais[k]);msg.textContent=(d.completo?"Eventos registrados nas últimas 24 horas.":"Histórico parcial.")+" Pontos próximos podem ser deslocados visualmente; consulte o horário exato.";desenhar();}catch(e){msg.textContent="Não foi possível consultar o histórico NFC.";}finally{ocupado=false;}}
 atualizar();setInterval(atualizar,15000);
})();

(() => {
    const estado = document.getElementById("portaEstado");
    if (!estado) return;
    const botao = document.getElementById("portaAbrir");
    const mensagem = document.getElementById("portaMensagem");
    let consultando = false, enviando = false, fechada = false, bloqueadoAte = 0;
    function atualizarBotao() {
        botao.disabled = enviando || !fechada || Date.now() < bloqueadoAte;
    }
    async function consultar() {
        if (consultando || enviando) return;
        consultando = true;
        try {
            const r = await fetchAdministrativo("/api/porta", {cache:"no-store", signal:AbortSignal.timeout(4000)});
            if (!r.ok) throw Error();
            const d = await r.json();
            fechada = d.disponivel === true && d.aberta === false;
            estado.textContent = !d.disponivel ? "Sensor indisponível" : d.aberta ? "Aberta" : "Fechada";
            estado.dataset.estado = !d.disponivel ? "unknown" : d.aberta ? "open" : "closed";
        } catch(e) {
            fechada = false;
            estado.textContent = "Sem comunicação";
            estado.dataset.estado = "unknown";
        } finally { consultando = false; atualizarBotao(); }
    }
    botao.addEventListener("click", async () => {
        if (botao.disabled) return;
        enviando = true; atualizarBotao();
        mensagem.textContent = "Solicitando liberação da tranca...";
        try {
            const r = await fetchAdministrativo("/api/porta/abrir", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirmar:true}),signal:AbortSignal.timeout(5000)});
            const d = await r.json();
            if (!r.ok) throw Error(d.erro || "Solicitação recusada.");
            mensagem.textContent = "Tranca liberada por 3 segundos. O sensor indica se a porta foi aberta.";
        } catch(e) {
            mensagem.textContent = "Não foi possível confirmar a liberação: " + e.message;
        } finally {
            bloqueadoAte = Date.now() + 3000;
            enviando = false; fechada = false; atualizarBotao(); consultar();
        }
    });
    consultar(); setInterval(consultar, 2000);
})();
