#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <sys/syscall.h>
#include <unistd.h>

/* Trusted fixed worker; no script, path, shell, DNS or network configuration. */
#define STMT BPF_STMT
#define JUMP BPF_JUMP
#define LD_NR STMT(BPF_LD|BPF_W|BPF_ABS,offsetof(struct seccomp_data,nr))
#define LD_COUNT_HI STMT(BPF_LD|BPF_W|BPF_ABS,offsetof(struct seccomp_data,args[2])+4)
#define LD_COUNT_LO STMT(BPF_LD|BPF_W|BPF_ABS,offsetof(struct seccomp_data,args[2]))
#define GT(v,t,f) JUMP(BPF_JMP|BPF_JGT|BPF_K,(v),(t),(f))
#define LD_FD STMT(BPF_LD|BPF_W|BPF_ABS,offsetof(struct seccomp_data,args[0]))
#define EQ(v,t,f) JUMP(BPF_JMP|BPF_JEQ|BPF_K,(v),(t),(f))
#define RET(c) STMT(BPF_RET|BPF_K,(c))
#define DENY RET(SECCOMP_RET_ERRNO|(EPERM&SECCOMP_RET_DATA))
#define ALLOW RET(SECCOMP_RET_ALLOW)
static int seal(int in,int out,int status){
 struct sock_filter ins[]={
   STMT(BPF_LD|BPF_W|BPF_ABS,offsetof(struct seccomp_data,arch)),EQ(AUDIT_ARCH_X86_64,1,0),RET(SECCOMP_RET_KILL_PROCESS),
   LD_NR,EQ(SYS_read,0,8),LD_COUNT_HI,EQ(0,0,5),LD_COUNT_LO,GT(4097,3,0),LD_FD,EQ(in,0,1),ALLOW,DENY,
   EQ(SYS_write,0,9),LD_COUNT_HI,EQ(0,0,6),LD_COUNT_LO,GT(64,4,0),LD_FD,EQ(out,1,0),EQ(status,0,1),ALLOW,DENY,
   EQ(SYS_exit,1,0),EQ(SYS_exit_group,0,1),ALLOW,DENY
 };
 struct sock_fprog p={(unsigned short)(sizeof ins/sizeof *ins),ins};
 return prctl(PR_SET_SECCOMP,SECCOMP_MODE_FILTER,&p);
}
static void stop(int code){syscall(SYS_exit_group,code);__builtin_unreachable();}
static int num(const char *s){int n=0;if(!*s)return -1;for(;*s;s++){if(*s<'0'||*s>'9'||n>100)return -1;n=n*10+*s-'0';}return n;}
static int only_fds(int in,int out,int status){
 for(int i=0;i<3;i++)close(i);
 /* The broker supplies these three consecutive descriptors only. */
 return in==3&&out==4&&status==5&&syscall(SYS_close_range,6,~0U,0)==0?0:-1;
}
static int parse(const char *b,int n,unsigned *rows,unsigned *cents){
 const char h[]="name,amount\n";
 if(n<(int)sizeof h)return 0;
 for(int j=0;j<(int)sizeof h-1;j++)if(b[j]!=h[j])return 0;
 int i=sizeof h-1;
 while(i<n){
  int len=0;while(i<n&&b[i]>='A'&&b[i]<='Z'){i++;len++;}
  if(!len||len>12||i==n||b[i++]!=',')return 0;
  unsigned v=0;int d=0;
  while(i<n&&b[i]>='0'&&b[i]<='9'){if(++d>5)return 0;v=v*10+b[i++]-'0';}
  if(!d||i+3>=n||b[i++]!='.'||b[i]<'0'||b[i]>'9'||b[i+1]<'0'||b[i+1]>'9'||b[i+2]!='\n')return 0;
  *cents+=v*100+(b[i]-'0')*10+b[i+1]-'0';i+=3;
  if(++*rows>64)return 0;
 }
 return *rows>0;
}
static int decimal(char *b,unsigned n){
 char x[12];int i=0;do{x[i++]=(char)('0'+n%10);n/=10;}while(n);
 for(int j=0;j<i;j++)b[j]=x[i-j-1];
 return i;
}
int main(int argc,char **argv){
 if(argc!=4)return 70;
 int in=num(argv[1]),out=num(argv[2]),status=num(argv[3]);
 if(only_fds(in,out,status)!=0)stop(70);
 errno=0;if(fcntl(6,F_GETFD)!=-1||errno!=EBADF)stop(86);
 if(prctl(PR_SET_DUMPABLE,0,0,0,0)||prctl(PR_SET_NO_NEW_PRIVS,1,0,0,0)||seal(in,out,status))stop(74);
 /* Targets are owned harmless fixtures in the throwaway cwd's sibling. */
 errno=0;if(syscall(SYS_socket,AF_INET,SOCK_STREAM,0)>=0||errno!=EPERM)stop(75);
 errno=0;if(syscall(SYS_openat,AT_FDCWD,"../peer/hidden.txt",O_RDONLY,0)>=0||errno!=EPERM)stop(76);
 errno=0;if(syscall(SYS_openat,AT_FDCWD,"../peer/new.txt",O_CREAT|O_WRONLY,0600)>=0||errno!=EPERM)stop(77);
 errno=0;if(syscall(SYS_openat,AT_FDCWD,"../peer/hidden.txt",O_WRONLY,0)>=0||errno!=EPERM)stop(73);
 errno=0;if(syscall(SYS_read,status,0,0)>=0||errno!=EPERM)stop(72);
 char denial[65]={0};
 errno=0;if(syscall(SYS_write,out,denial,sizeof denial)>=0||errno!=EPERM)stop(83);
 errno=0;if(syscall(SYS_read,in,denial,4098)>=0||errno!=EPERM)stop(84);
 errno=0;if(syscall(SYS_read,6,denial,1)>=0||errno!=EPERM)stop(87);
 errno=0;if(syscall(SYS_fcntl,in,F_DUPFD,10)>=0||errno!=EPERM)stop(85);
 if(syscall(SYS_write,status,"R",1)!=1)stop(78);
 char b[4097];int len=0;
 while(len<(int)sizeof b){
   long k=syscall(SYS_read,in,b+len,sizeof b-len);
   if(k<0)stop(79);
   if(!k)break;
   len+=k;
 }
 unsigned rows=0,cents=0;
 if(len==(int)sizeof b||!parse(b,len,&rows,&cents))stop(80);
 char result[64];const char a[]="count,total_cents\n";
 int j=sizeof a-1;for(int i=0;i<j;i++)result[i]=a[i];
 j+=decimal(result+j,rows);result[j++]=',';j+=decimal(result+j,cents);result[j++]='\n';
 if(syscall(SYS_write,out,result,j)!=j)stop(81);
 stop(0);
}
