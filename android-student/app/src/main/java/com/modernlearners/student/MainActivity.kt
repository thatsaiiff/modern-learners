package com.modernlearners.student

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import androidx.activity.compose.BackHandler
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.modernlearners.student.ui.MainTab
import com.modernlearners.student.ui.MainViewModel
import com.modernlearners.student.ui.components.*
import com.modernlearners.student.ui.screens.*
import com.modernlearners.student.ui.theme.LocalGlassPalette
import com.modernlearners.student.ui.theme.ModernLearnersTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val vm: MainViewModel = viewModel()
            var showHeroDrop by rememberSaveable { mutableStateOf(true) }
            LaunchedEffect(Unit) {
                kotlinx.coroutines.delay(950)
                showHeroDrop = false
            }

            ModernLearnersTheme(darkTheme = vm.isDark) {
                val view = LocalView.current
                SideEffect {
                    WindowCompat.getInsetsController(window, view).apply {
                        isAppearanceLightStatusBars = !vm.isDark
                        isAppearanceLightNavigationBars = !vm.isDark
                    }
                }
                Box(modifier = Modifier.fillMaxSize()) {
                    StudentRootShell(vm)
                    AnimatedVisibility(
                        visible = showHeroDrop,
                        exit = slideOutVertically(
                            animationSpec = tween(durationMillis = 680),
                            targetOffsetY = { fullHeight -> fullHeight }
                        ) + fadeOut(tween(420))
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(Color(0xFFD9BC85)),
                            contentAlignment = Alignment.Center
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                MindoraWeaveMark(
                                    size = 76.dp,
                                    primaryColor = Color(0xFF101114),
                                    accentColor = Color(0xFF6B4F19),
                                    animateSheen = true
                                )
                                Spacer(Modifier.height(14.dp))
                                Text(
                                    text = "MINDORA",
                                    color = Color(0xFF101114),
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 15.sp,
                                    letterSpacing = 3.6.sp
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StudentRootShell(vm: MainViewModel) {
    val p = LocalGlassPalette.current

    val activeExam = vm.activeExamDelivery
    val activePractice = vm.activePracticeAttempt
    val activeResult = vm.activeResultDetail
    val activeSess = vm.session

    when {
        vm.isBootstrapping -> {
            CosmicBackground {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        MlBrandLogo(size = 56.dp, showWordmark = false)
                        Spacer(modifier = Modifier.height(14.dp))
                        CircularProgressIndicator(color = p.brand)
                    }
                }
            }
        }

        activeExam != null -> {
            ExamRunnerScreen(
                delivery = activeExam,
                isSubmitting = vm.isSubmittingExam,
                isUploading = vm.isUploadingPhoto,
                statusBanner = vm.bannerMessage ?: vm.errorMessage,
                onSaveAnswer = vm::saveExamAnswer,
                onUploadHandwritten = vm::uploadHandwrittenAnswer,
                onSubmitExam = vm::submitCurrentExam,
                onExitWarningDismiss = vm::clearAlerts
            )
        }

        activePractice != null -> {
            PracticeRunnerScreen(
                payload = activePractice,
                isSubmitting = vm.isBusy,
                onSaveAnswer = vm::savePracticeAnswer,
                onSubmitPractice = vm::submitPracticeAttempt
            )
        }

        activeResult != null -> {
            ResultDetailScreen(
                detail = activeResult,
                onBack = { vm.activeResultDetail = null }
            )
        }

        activeSess == null -> {
            LoginScreen(
                initialRollNumber = vm.savedRollNumber,
                isDark = vm.isDark,
                isLoading = vm.isBusy,
                errorMessage = vm.errorMessage,
                onToggleTheme = vm::toggleTheme,
                onLoginSubmit = vm::login,
                onClearError = vm::clearAlerts
            )
        }

        else -> {
            val sess = activeSess
            CosmicBackground {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .statusBarsPadding()
                        .navigationBarsPadding()
                ) {
                    Row(
                        Modifier.fillMaxWidth().padding(start = 16.dp, end = 10.dp, top = 6.dp, bottom = 2.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        MlBrandLogo(size = 34.dp, subtitle = "Class ${sess.classNumber}")
                        Spacer(Modifier.weight(1f))
                        if (vm.activeTab == MainTab.HOMEWORK) {
                            GlassPillBadge(
                                text = "48h Zone",
                                fg = p.warningFg,
                                bg = p.warningBg,
                                border = p.warningBorder
                            )
                            Spacer(Modifier.width(4.dp))
                        }
                        IconButton(onClick = vm::openProfileDialog) {
                            Icon(Icons.Rounded.ManageAccounts, contentDescription = "Profile & PIN", tint = p.inkSecondary)
                        }
                        IconButton(onClick = vm::toggleTheme) {
                            Icon(if (vm.isDark) Icons.Rounded.LightMode else Icons.Rounded.DarkMode,
                                contentDescription = if (vm.isDark) "Use light mode" else "Use dark mode", tint = p.brandLight)
                        }
                    }

                    // Toast / Alert Strip
                    val alertText = vm.errorMessage ?: vm.bannerMessage
                    val isErr = vm.errorMessage != null
                    if (!alertText.isNullOrBlank()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 6.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            GlassPillBadge(
                                text = alertText,
                                fg = if (isErr) p.dangerFg else p.successFg,
                                bg = if (isErr) p.dangerBg else p.successBg,
                                border = if (isErr) p.dangerBorder else p.successBorder,
                                modifier = Modifier.weight(1f)
                            )
                            TextButton(onClick = vm::clearAlerts) {
                                Text("Dismiss", fontSize = 11.sp)
                            }
                        }
                    }

                    // Smooth iOS Liquid Glass Tab Transitions
                    Box(modifier = Modifier.weight(1f)) {
                        AnimatedContent(
                            targetState = vm.activeTab,
                            transitionSpec = {
                                (fadeIn(tween(260)) + slideInHorizontally(tween(260)) { it / 16 }) togetherWith
                                    (fadeOut(tween(180)) + slideOutHorizontally(tween(180)) { -it / 16 })
                            },
                            label = "tab_switch"
                        ) { tab ->
                            when (tab) {
                                MainTab.FEES -> FeesScreen()
                                MainTab.HOME -> HomeScreen(
                                    session = sess,
                                    exams = vm.exams,
                                    homeworkMetrics = vm.homeworkOverview?.metrics,
                                    attendance = vm.attendance,
                                    syllabusStats = vm.syllabusOverview?.stats,
                                    isLoading = vm.isBusy,
                                    onRefresh = vm::refreshAllData,
                                    onSelfCheckIn = vm::selfCheckInAttendance,
                                    onStartOrResumeExam = vm::startOrResumeExam,
                                    onOpenResult = vm::openResultDetail,
                                    onGoTab = { id ->
                                        MainTab.entries.find { it.id == id }?.let(vm::selectTab)
                                    }
                                )
                                MainTab.HOMEWORK -> HomeworkScreen(
                                    overview = vm.homeworkOverview,
                                    errorMessage = vm.homeworkError,
                                    isBusy = vm.isBusy,
                                    onRefresh = vm::refreshHomework,
                                    onOpenTutor = { vm.selectTab(MainTab.TUTOR) },
                                    onSubmitHomework = vm::submitHomework
                                )
                                MainTab.PRACTICE -> PracticeScreen(
                                    completedTopics = vm.completedTopics,
                                    myPapers = vm.myPracticePapers,
                                    classSharedPapers = vm.classSharedPapers,
                                    isGenerating = vm.isBusy,
                                    onGeneratePaper = vm::generatePracticePaper,
                                    onImportHtml = vm::importPracticeHtml,
                                    onToggleVisibility = vm::togglePracticeVisibility,
                                    onStartPracticePaper = vm::startPracticePaper,
                                    onOpenPracticeResult = vm::openPracticeResult
                                )
                                MainTab.SYLLABUS -> SyllabusScreen(
                                    overview = vm.syllabusOverview,
                                    isBusy = vm.isBusy,
                                    onCreatePlan = vm::createSyllabusPlan,
                                    onUpdateTopic = vm::updateSyllabusTopic,
                                    onDeleteTopic = vm::deleteSyllabusTopic,
                                    onReplan = vm::replanSyllabus
                                )
                                MainTab.TUTOR -> AiTutorScreen(
                                    history = vm.tutorHistory,
                                    videos = vm.studyVideos,
                                    isSending = vm.isBusy,
                                    onAskTutor = vm::askAiTutor,
                                    onSearchVideos = vm::searchVideos
                                )
                                MainTab.ATTENDANCE -> AttendanceScreen(
                                    attendance = vm.attendance,
                                    isCheckingIn = vm.isBusy,
                                    onSelfCheckIn = vm::selfCheckInAttendance
                                )
                                MainTab.PERFORMANCE -> PerformanceScreen(analytics = vm.analytics)
                                MainTab.RESULTS -> ResultsScreen(
                                    results = vm.results,
                                    onOpenDetail = vm::openResultDetail,
                                    onRequestRetake = vm::requestRetake
                                )
                                MainTab.LEADERBOARD -> LeaderboardScreen(
                                    leaderboard = vm.leaderboard,
                                    selectedType = vm.leaderboardType,
                                    onChangeType = vm::changeLeaderboardType
                                )
                                MainTab.REPORT -> ReportCardScreen(reportCard = vm.reportCard)
                            }
                        }
                    }
                    StudentDock(vm.activeTab, vm::selectTab, vm::logout)
                }
            }
        }
    }

    vm.activePracticeResult?.let { pr ->
        PracticeResultDialog(detail = pr, onClose = { vm.activePracticeResult = null })
    }

    if (vm.showProfileDialog && activeSess != null) {
        ProfilePinDialog(
            session = activeSess,
            profileState = vm.profileState,
            isBusy = vm.isBusy,
            onDismiss = { vm.showProfileDialog = false },
            onSaveProfile = vm::updateProfile,
            onChangePin = vm::changePin
        )
    }
}

private fun tabIcon(tab: MainTab): ImageVector = when (tab) {
    MainTab.FEES -> Icons.Rounded.AccountBalanceWallet
    MainTab.HOME -> Icons.Rounded.Home
    MainTab.HOMEWORK -> Icons.Rounded.MenuBook
    MainTab.PRACTICE -> Icons.Rounded.Quiz
    MainTab.SYLLABUS -> Icons.Rounded.Checklist
    MainTab.TUTOR -> Icons.Rounded.AutoAwesome
    MainTab.ATTENDANCE -> Icons.Rounded.HowToReg
    MainTab.PERFORMANCE -> Icons.Rounded.Insights
    MainTab.RESULTS -> Icons.Rounded.WorkspacePremium
    MainTab.LEADERBOARD -> Icons.Rounded.Leaderboard
    MainTab.REPORT -> Icons.Rounded.Description
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StudentDock(activeTab: MainTab, onTab: (MainTab) -> Unit, onLogout: () -> Unit) {
    val p = LocalGlassPalette.current
    var showMore by rememberSaveable { mutableStateOf(false) }
    val primary = remember { listOf(MainTab.HOME, MainTab.HOMEWORK, MainTab.ATTENDANCE, MainTab.FEES) }
    BackHandler(enabled = activeTab != MainTab.HOME && !showMore) { onTab(MainTab.HOME) }
    LiquidGlassCard(
        Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 2.dp, bottom = 6.dp),
        cornerRadius = 26.dp, raised = true, contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
    ) {
        NavigationBar(containerColor = Color.Transparent, tonalElevation = 0.dp,
            windowInsets = WindowInsets(0, 0, 0, 0), modifier = Modifier.height(68.dp)) {
            val colors = NavigationBarItemDefaults.colors(
                selectedIconColor = p.brandLight, selectedTextColor = p.inkPrimary,
                unselectedIconColor = p.inkSecondary, unselectedTextColor = p.inkSecondary, indicatorColor = p.brandBg)
            primary.forEach { tab ->
                val shortLabel = when (tab) {
                    MainTab.ATTENDANCE -> "Check-In"
                    else -> tab.label
                }
                NavigationBarItem(
                    selected = activeTab == tab, onClick = { onTab(tab) }, colors = colors,
                    icon = { Icon(tabIcon(tab), null) },
                    label = { Text(shortLabel, fontSize = 10.sp, maxLines = 1, softWrap = false) }
                )
            }
            NavigationBarItem(
                selected = activeTab !in primary || showMore, onClick = { showMore = true }, colors = colors,
                icon = { Icon(Icons.Rounded.Apps, null) },
                label = { Text("More", fontSize = 10.sp, maxLines = 1, softWrap = false) }
            )
        }
    }
    if (showMore) {
        ModalBottomSheet(onDismissRequest = { showMore = false }, containerColor = p.dialogBg) {
            LazyColumn(contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 20.dp)) {
                item { Text("Your workspace", color = p.inkPrimary, fontSize = 26.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 12.dp)) }
                items(MainTab.entries.filterNot(primary::contains)) { tab ->
                    ListItem(
                        headlineContent = { Text(tab.label, fontWeight = if (activeTab == tab) FontWeight.Bold else FontWeight.Medium) },
                        leadingContent = { Icon(tabIcon(tab), null, tint = p.brandLight) },
                        trailingContent = { Icon(Icons.Rounded.ChevronRight, null, tint = p.inkMuted) },
                        colors = ListItemDefaults.colors(containerColor = Color.Transparent),
                        modifier = Modifier.clickable { showMore = false; onTab(tab) }
                    )
                }
                item {
                    HorizontalDivider(color = p.cardBorder)
                    TextButton(onClick = { showMore = false; onLogout() }) {
                        Icon(Icons.Rounded.Logout, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("Sign out")
                    }
                }
            }
        }
    }
}
