// Relógio que anda mais depressa, só para o laboratório das Provações (#1570): LD_PRELOAD no map-server de teste. O selftest soma milissegundos em mgt_ms.
//   gcc -shared -fPIC -O2 -o relogio.so relogio.c
#define _GNU_SOURCE
#include <sys/syscall.h>
#include <sys/time.h>
#include <time.h>
#include <unistd.h>
long long mgt_ms = 0;
static void liga(void);
int clock_gettime(clockid_t c, struct timespec* t) {
	static int ligado = 0;
	if (!ligado && mgt_ms != 0) {
		ligado = 1;
		liga();
	}
	const int r = (int)syscall(SYS_clock_gettime, c, t);
	if (r == 0 && c == CLOCK_MONOTONIC) {
		const long long n = t->tv_nsec + mgt_ms % 1000 * 1000000LL;
		t->tv_sec += mgt_ms / 1000 + n / 1000000000LL;
		t->tv_nsec = n % 1000000000LL;
	}
	return r;
}
// Caiu? Os endereços da pilha que apontam para o map-server, para o addr2line (o binário do container midgard-build tem os símbolos).
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ucontext.h>
static void caiu(int s, siginfo_t* i, void* u) {
	(void)i;
	unsigned long ini = 0, fim = 0, a, b;
	char l[512], nome[256] = "", este[256];
	FILE* f = fopen("/proc/self/maps", "r");
	while (f && fgets(l, sizeof l, f)) {
		este[0] = 0;
		if (sscanf(l, "%lx-%lx %*s %*s %*s %*s %255s", &a, &b, este) < 2)
			continue;
		if (!ini) { ini = a; strcpy(nome, este); }
		if (!strcmp(nome, este)) fim = b;
	}
	const ucontext_t* c = u;
	const unsigned long* p = (const unsigned long*)c->uc_mcontext.gregs[REG_RSP];
	printf("\nMGT lab caiu %d: %lx", s, (unsigned long)c->uc_mcontext.gregs[REG_RIP] - ini);
	for (int n = 0, k = 0; n < 1500 && k < 24; ++n)
		if (p[n] > ini && p[n] < fim) { printf(" %lx", p[n] - ini); ++k; }
	printf("\n");
	fflush(stdout);
	_exit(139);
}
static void liga(void) {   // só depois de o map-server pôr os dele: na primeira leitura do relógio com o laboratório ligado
	struct sigaction a;
	memset(&a, 0, sizeof a);
	a.sa_sigaction = caiu;
	a.sa_flags = SA_SIGINFO;
	sigaction(SIGSEGV, &a, 0);
	sigaction(SIGABRT, &a, 0);
}
