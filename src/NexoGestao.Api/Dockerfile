FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY src/NexoGestao.Api/*.csproj ./src/NexoGestao.Api/
RUN dotnet restore ./src/NexoGestao.Api/NexoGestao.Api.csproj -r linux-x64 -p:PublishReadyToRun=true
COPY src/NexoGestao.Api/. ./src/NexoGestao.Api/
# ReadyToRun: o código já vai pré-compilado, então o servidor grátis (0,1 CPU) acorda mais rápido.
# Medido no teste de carga com 0,1 CPU: primeira página em ~17 s em vez de ~28 s depois de ligar.
RUN dotnet publish ./src/NexoGestao.Api/NexoGestao.Api.csproj -c Release -r linux-x64 --self-contained false -p:PublishReadyToRun=true -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app .
EXPOSE 8080
# O servidor roda com o usuário comum "app" da própria imagem da Microsoft, nunca como root (auditoria B3):
# se alguém achar uma falha no servidor, não ganha poder de administrador do container.
USER $APP_UID
# Render injeta a variável PORT; escutamos nela (com 8080 como fallback local).
ENTRYPOINT ["sh", "-c", "ASPNETCORE_URLS=http://+:${PORT:-8080} dotnet NexoGestao.Api.dll"]
